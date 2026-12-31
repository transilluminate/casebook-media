import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { casebookAt, inCasebook, versionOf } from '../to/casebook.ts';
import { whyNot } from '../to/learners.ts';
import { putIn } from '../to/put.ts';
import { itemSchema } from '../format/schema.ts';
import { readItem, sha256 } from '../format/store.ts';
import { fromCasebook } from '../from/casebook.ts';

const item = (id: string, sha256: string, source: object = { site: 'radiopaedia', ref: '1' }) => ({ id, media: { sha256 }, source }) as any;
/** A small Casebook: files by their path in content/. */
const casebook = (files: Record<string, string>) => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'casebook-')); for (const [f, text] of Object.entries(files)) { const at = path.join(root, 'casebook/content', f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); } return path.join(root, 'casebook'); };

test('finds what Casebook has by what sent it, its file or its ECG, and the cases that show it', () => {
  const at = casebook({
    'media/head/a-scan/media.yaml': 'sha256: aaa\nsource: { site: radiopaedia }', 'media/ecg/af/media.yaml': 'sha256: changed\nsource: { site: ptb-xl, record: 12 }', 'media/clips/heart/media.yaml': 'item: my-heart\nsha256: other', 'media/head/not-ours/media.yaml': 'sha256: zzz', 'media/head/broken/media.yaml': 'a: [',
    'cases/x/fall/case.yaml': 'title: A fall', 'cases/x/fall/case.ink': 'Look. # image: a-scan\n* [Go]\n Again #spot: a-scan', 'cases/x/fast/case.yaml': 'title: Fast', 'cases/x/fast/parts/more.ink': '# monitor: af', 'cases/x/fast/case.ink': 'Now # ecg: af and # image: a-scan',
  });
  const got = inCasebook(at, [item('mine', 'aaa'), item('ecg', 'b', { site: 'ptb-xl', ref: '12' }), item('my-heart', 'c'), item('new', 'd'), item('not-ours', 'e')]);
  assert.deepEqual(got, { mine: { id: 'a-scan', folder: 'content/media/head/a-scan', cases: ['A fall', 'Fast'], is: 'its own' }, ecg: { id: 'af', folder: 'content/media/ecg/af', cases: ['Fast', 'x/fast/parts'], is: 'its own' }, 'my-heart': { id: 'heart', folder: 'content/media/clips/heart', cases: [], is: 'older' } });
});
test('looks for Casebook beside this folder, or where it’s told', () => {
  const at = casebook({ 'media/head/x/media.yaml': '' }), beside = path.join(path.dirname(at), 'casebook-media');
  assert.equal(casebookAt(beside, undefined), at); assert.equal(casebookAt('/nowhere/much', at), at); assert.equal(casebookAt(beside, './nothing'), null);
});

const real = (id: string) => { const dir = path.resolve('items', id); return { dir, item: structuredClone(readItem(dir).item!) as any }; }, drawing = { view: [0, 0, 1, 1], marks: {} } as any, READS = { '../scripts/lib/drawn.ts': '' };
const read = (at: string, folder: string) => { const text = fs.readFileSync(path.join(at, folder, 'media.yaml'), 'utf8'); return { text, yaml: parse(text) }; };

test('puts a picture there with its words, and again in the same place, keeping what a case asks about it', () => {
  const { dir, item } = real('ct-subdural'); item.checked = null; const at = casebook({ ...READS, 'media/ecg/ct-subdural/media.yaml': 'sha256: zzz' }), first = putIn(at, item, dir, { drawing });
  assert.deepEqual(first, { id: 'ct-subdural-2', folder: 'content/media/images/ct-subdural-2', cases: [], is: 'same' }); const { text, yaml } = read(at, first.folder);
  assert.match(text, /^# UNREVIEWED DRAFT: not checked by a clinician. Not for clinical use.\n# From Casebook Media/); assert.equal(yaml.item, item.id); assert.equal(yaml.version, versionOf(item)); assert.equal(yaml.source.rid, 180386); assert.equal(yaml.source.says, undefined); assert.equal(yaml.sha256, item.media.sha256);
  assert.ok(yaml.layers.flatMap((l: any) => l.marks).every((m: any) => Object.keys(m).every((k) => ['id', 'label', 'describe'].includes(k)))); assert.deepEqual(fs.readdirSync(path.join(at, first.folder)).sort(), ['drawn.json', 'image.png', 'media.yaml']);
  const mark = yaml.layers[0].marks[0]; fs.appendFileSync(path.join(at, first.folder, 'media.yaml'), `# Only this one matters.\nspot:\n  ask: Anything here? # said by the registrar\n  find: [${mark.id}]\n`);
  item.title = 'Another title'; assert.equal(inCasebook(at, [item])[item.id]!.is, 'older'); item.checked = { by: 'Someone', on: '2026-12-30' };
  const again = putIn(at, item, dir, { drawing, picture: { type: 'jpg', data: 'AAAA' } }), now = read(at, again.folder); assert.deepEqual(again, first); assert.equal(now.yaml.title, 'Another title'); assert.deepEqual(now.yaml.spot, { ask: 'Anything here?', find: [mark.id] }); assert.match(now.text, /said by the registrar/); assert.match(now.text, /^# Marks checked by Someone, 2026-12-30\./);
  assert.deepEqual(fs.readdirSync(path.join(at, again.folder)).sort(), ['drawn.json', 'image.jpg', 'media.yaml']);
  item.marks = []; assert.throws(() => putIn(at, item, dir, { drawing }), new RegExp(`a case asks learners to find “${mark.label}”`)); assert.equal(read(at, again.folder).text, now.text);
});
test('puts an ECG there with its marks as Casebook draws them, in the one it had already', () => {
  const { dir, item } = real('ecg-af-fast'), at = casebook({ ...READS, 'media/ecg/an-old-name/media.yaml': 'source: { site: ptb-xl, record: 14343 }\nfile: ecg.json' }); item.marks = [{ id: 'one', label: 'Every beat', shape: 'beats', lead: 'II', from: 0, to: 10, gaps: true }]; item.marks.push({ id: 'two', label: 'In two leads', shape: 'group', children: [{ id: 'a', shape: 'arrow', lead: 'V1', at: 1.5, text: 'P' }, { id: 'b', shape: 'box', lead: 'II', from: 1, to: 2 }] });
  const p = putIn(at, item, dir, {}), { yaml } = read(at, p.folder), marks = yaml.layers.flatMap((l: any) => l.marks); assert.equal(p.folder, 'content/media/ecg/an-old-name'); assert.deepEqual(yaml.source, { site: 'ptb-xl', record: 14343, saved: '2026-12-21' }); assert.equal(yaml.drawn, undefined);
  assert.deepEqual(marks.find((m: any) => m.id === 'one').beats, { from: 0, to: 10, gaps: true }); assert.deepEqual(marks.find((m: any) => m.id === 'two'), { id: 'two', label: 'In two leads', lead: 'V1', arrows: [{ at: 1.5, label: 'P' }], boxes: [{ lead: 'II', from: 1, to: 2 }] });
});
test('says why something can’t go, and won’t write to a Casebook too old to read it', () => {
  assert.equal(whyNot(real('ct-subdural').item), ''); assert.equal(whyNot(real('ecg-af-fast').item), ''); assert.match(whyNot(real('pvcs-two-shapes').item), /12-lead/); assert.match(whyNot({ ...real('ct-subdural').item, source: { site: 'elsewhere' } }), /only takes pictures from/);
  const { dir, item } = real('ct-subdural'), at = casebook({ 'media/head/x/media.yaml': '' }); assert.throws(() => putIn(at, item, dir, { drawing }), /too old/); assert.throws(() => putIn(casebook({ ...READS, 'media/head/x/media.yaml': '' }), item, dir, {}), /didn’t send/);
});
test('a figure from an open paper comes from Casebook with its credit, and goes back to the same place just as it was', () => {
  const picture = fs.readFileSync('items/xray-hip/image.jpg'), source = { site: 'figure', by: 'Someone A', paper: 'A case', journal: 'A journal 2019', doi: '10.1234/abc', figure: 'Figure 2', saved: '2026-12-27' };
  const at = casebook({ ...READS, 'media/heart/a-figure/media.yaml': `# UNREVIEWED DRAFT: not checked by a clinician. Not for clinical use.\n# A real patient.\ntitle: 12-lead ECG\nalt: Wide complexes\nfile: image.jpg\nsha256: ${sha256(picture)}\nsource: ${JSON.stringify(source)}\nlicence: CC BY 4.0\nlayers: []\n` }), folder = path.join(at, 'content/media/heart/a-figure'); fs.writeFileSync(path.join(folder, 'image.jpg'), picture);
  const { item } = fromCasebook(folder); itemSchema.parse(item); assert.equal(item.source.says, 'A real patient.'); assert.equal(item.credit.map((c) => c.text).join(''), 'Someone A. A case. A journal 2019. Figure 2'); assert.equal(item.credit[1]!.url, 'https://doi.org/10.1234/abc'); assert.equal(whyNot(item), '');
  const p = putIn(at, item, folder, { drawing }); assert.equal(p.folder, 'content/media/heart/a-figure'); assert.deepEqual(read(at, p.folder).yaml.source, source);
});
test('an ECG traced from an open paper goes to Casebook crediting it, comes back just as it was, and has marks only where it was printed', () => {
  const { dir, item } = real('ecg-slow-broad'), at = casebook({ ...READS }); assert.equal(whyNot(item), ''); item.title = 'A traced one';
  item.marks = [{ id: 'p', label: 'P waves', shape: 'group', children: [{ id: 'a', shape: 'arrow', lead: 'III', at: 0.336, text: 'P' }, { id: 'b', shape: 'arrow', lead: 'III', at: 1.079 }] }, { id: 'q', label: 'Beats', shape: 'beats', lead: 'II', from: 0, to: 10 }];
  const p = putIn(at, item, dir, {}), folder = path.join(at, p.folder), { yaml } = read(at, p.folder); assert.equal(p.folder, 'content/media/ecg/ecg-slow-broad');
  assert.deepEqual(yaml.source, { site: 'figure', by: 'Diribe N, Le J', paper: item.source.figure.paper, journal: 'Clinical Practice and Cases in Emergency Medicine 2019', doi: '10.5811/cpcem.2019.5.43118', figure: 'The Image', saved: '2026-12-27' }); assert.equal(yaml.file, 'ecg.json'); assert.equal(yaml.licence, 'CC BY 4.0');
  const back = fromCasebook(folder).item; itemSchema.parse(back); const { says: _, ...source } = item.source; assert.deepEqual(back.source, source); assert.deepEqual(back.credit, item.credit); assert.deepEqual(back.media, item.media); assert.equal(back.marks.length, 2);
  item.marks[0].children.push({ id: 'c', shape: 'arrow', lead: 'V1', at: 1 }); assert.throws(() => putIn(at, item, dir, {}), /“P waves” is on V1 at 1 s, and the print only shows V1 from 5 to 7.5 s/); item.marks[0].children[2].at = 6; putIn(at, item, dir, {});
});
