import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { itemSchema, problemsIn } from '../format/schema.ts';
import { convert, itemDirs, outlinesOf, pretty, readItem } from '../format/store.ts';
import { drawn, labelsOf } from '../format/tree.ts';
import { fromLayers, upgrade } from '../format/upgrade.ts';
import { readHeader, readNotes, readSamples } from '../from/wfdb.ts';
import { toYaml } from '../to/yaml.ts';

const root = path.join(import.meta.dirname, '..'), load = (id: string) => structuredClone(readItem(path.join(root, 'items', id)).item!) as any;
const wrong = (item: unknown) => { const r = itemSchema.safeParse(item); return r.success ? [] : problemsIn(r.error); };

test('every item here is well formed, and its files are the ones it was marked on', () => {
  const dirs = itemDirs(root); assert.ok(dirs.length >= 5);
  for (const d of dirs) assert.deepEqual(readItem(d).problems, [], path.basename(d));
});
test('one label holds many shapes', () => { const m = labelsOf(load('pvcs-two-shapes')); assert.deepEqual(m.map((x) => x.shapes.length), [6, 2]); });
test('a shape must suit what it is on, and be on it', () => {
  const e = load('ecg-af-fast'), put = (s: object) => { const x = structuredClone(e); x.marks[1] = { id: 'one', ...s }; return wrong(x).join(); };
  assert.equal(put({ shape: 'box', lead: 'V1', from: 5, to: 6 }), '');
  assert.match(put({ shape: 'box', lead: 'V9', from: 1, to: 2 }), /no lead V9/);
  assert.match(put({ shape: 'box', lead: 'II', from: 9, to: 11 }), /past the end/);
  assert.match(put({ shape: 'group', children: [{ id: 'two', shape: 'group', children: [{ id: 'three', shape: 'box', lead: 'II', from: 3, to: 2 }] }] }), /marks\.1\.children\.0\.children\.0\.from: starts after it ends/);
  assert.notEqual(put({ shape: 'area', points: [[0, 0], [1, 0], [1, 1]] }), '');
  assert.match(put({ id: 'irregular', shape: 'arrow', lead: 'II', at: 1 }), /two marks are called "irregular"/);
  // An empty group is somewhere to put things.
  assert.equal(put({ shape: 'group', children: [] }), '');
  const c = load('aaa'); c.marks[0].children[0].keys['99'] = c.marks[0].children[0].keys['0']; assert.match(wrong(c).join(), /after the clip ends/);
});
test('a NoDerivatives licence is refused', () => { const e = load('ecg-af-fast'); e.licence = 'CC BY-ND 4.0'; assert.match(wrong(e).join(), /NoDerivatives/); });
test('a changed file is noticed', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cal-')), 'ecg-af-fast'); fs.cpSync(path.join(root, 'items/ecg-af-fast'), dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'signal.json'), ' '); assert.match(readItem(dir).problems.join(), /has changed since it was marked/);
});
test('saving and reading again changes nothing', () => { for (const d of itemDirs(root)) { const t = fs.readFileSync(path.join(d, 'item.json'), 'utf8'); assert.equal(pretty(itemSchema.parse(JSON.parse(t))), t, path.basename(d)); } });

test('as YAML it is the same item, with each point on a line', () => { for (const d of itemDirs(root)) { const { item } = readItem(d), text = toYaml(item!); assert.deepEqual(itemSchema.parse(parse(text)), item); assert.doesNotMatch(text, /^\s+- -?\d/m); } });

const box = (from: number) => ({ shape: 'box', lead: 'II', from, to: from + 1 }), old = { calipers: 1, id: 'x', layers: [{ id: 'findings', label: 'Findings', marks: [{ id: 'one', label: 'One', describe: '', shapes: [box(1)] }, { id: 'two', label: 'Two', describe: 'Two of them', shapes: [box(2), box(4)] }] }, { id: 'rate', label: 'Rate', marks: [{ id: 'beats', label: 'Beats', describe: '', shapes: [{ shape: 'arrow', lead: 'II', at: 1, label: 'P' }] }] }] };
test('an item from before there was a tree: nothing is lost, and its labels keep their ids and numbers', () => {
  const { json, were } = upgrade(old); assert.equal(json.format, 2); assert.equal(json.layers, undefined);
  assert.deepEqual(json.marks, [{ id: 'one', label: 'One', ...box(1) }, { id: 'two', label: 'Two', describe: 'Two of them', shape: 'group', children: [{ id: 'box', ...box(2) }, { id: 'box-2', ...box(4) }] }, { id: 'rate', label: 'Rate', shape: 'group', children: [{ id: 'beats', label: 'Beats', shape: 'arrow', lead: 'II', at: 1, text: 'P' }] }]);
  assert.deepEqual(were, { 'one/0': 'one', 'two/0': 'box', 'two/1': 'box-2', 'beats/0': 'beats' }); assert.deepEqual(labelsOf(json).map((l) => [l.n, l.label, l.shapes.length]), [[0, 'One', 1], [1, 'Two', 2], [2, 'Beats', 1]]); assert.equal(upgrade(json).json, json);
});
test('pieces cut out of an area, kept as a list on it or as shapes in it, are now parts of a combined shape', () => {
  const ring = [[0.4, 0.4], [0.5, 0.4], [0.5, 0.5]], area = { shape: 'area', points: [[0, 0], [1, 0], [1, 1]], smooth: true }, had = [{ holes: [ring, ring] }, { children: [{ id: 'x', shape: 'cut', points: ring, smooth: true }, { id: 'y', shape: 'cut', points: ring, smooth: true }] }];
  const { item } = readItem(path.join(root, 'items/ct-subdural')), kept = (marks: unknown) => itemSchema.safeParse({ ...item, marks }).success;
  for (const old of had) {
    const was = { calipers: 2, marks: [{ id: 'g', shape: 'group', children: [{ id: 'a', label: 'A', colour: 'pink', ...area, ...old }] }, { id: 'cut-out', shape: 'point', at: [0, 0] }] }, { json } = upgrade(was), [whole] = json.marks[0].children;
    assert.deepEqual({ ...whole, children: 0 }, { id: 'a', label: 'A', colour: 'pink', shape: 'group', combined: true, children: 0 }); assert.deepEqual(whole.children.map(({ id: _, ...x }: any) => x), [area, { op: 'cut', shape: 'area', points: ring, smooth: true }, { op: 'cut', shape: 'area', points: ring, smooth: true }]);
    assert.deepEqual(json.marks[1], was.marks[1]); assert.equal(upgrade(json).json, json); assert.ok(kept(json.marks)); assert.ok(!kept([whole.children[1]]), 'only in a combined shape'); assert.ok(!kept([{ ...whole, children: [whole.children[0], { id: 'b', shape: 'point', at: [0, 0] }] }]), 'and nothing else is');
  }
  assert.ok(kept([{ id: 'a', ...area, handles: { 2: [0, 0, 0.1, 0.1] } }])); assert.ok(!kept([{ id: 'a', ...area, handles: { 3: [0, 0, 0.1, 0.1] } }]), 'of a point it has');
});
test('a clip from before: what was worked out for its outlines is still theirs, and converting twice does nothing', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cal-')), 'aaa'); fs.cpSync(path.join(root, 'items/aaa'), dir, { recursive: true });
  const now = load('aaa'), t = JSON.parse(fs.readFileSync(path.join(dir, 'tracks.json'), 'utf8')), { marks, ...rest } = now, bare = ({ id: _, label: _l, describe: _d, tissue: _t, ...s }: any) => s;
  fs.writeFileSync(path.join(dir, 'item.json'), pretty({ ...rest, format: undefined, calipers: 1, layers: [{ id: marks[0].id, label: marks[0].label, marks: marks[0].children.map((m: any) => ({ id: m.id, label: m.label, describe: m.describe ?? '', tissue: m.tissue, shapes: [bare(m)] })) }] }));
  fs.writeFileSync(path.join(dir, 'tracks.json'), JSON.stringify({ for: 'as it was', paths: Object.fromEntries(Object.entries(t.paths).map(([k, p]) => [`${k}/0`, p])) }));
  assert.equal(convert(dir), true); assert.deepEqual(readItem(dir), { item: now, problems: [] }); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'tracks.json'), 'utf8')), { for: outlinesOf(now), paths: t.paths }); assert.equal(convert(dir), false);
});
test('from Casebook’s layers, a label that shares its layer’s name still has an id of its own', () => { const { marks } = fromLayers([{ id: 'rate', label: 'Rate', marks: [{ id: 'rate', label: 'Rate', shapes: [box(1)] }] }]); assert.deepEqual(marks.map((m) => m.id), ['rate-2']); assert.equal(drawn(marks)[0]!.owner, 'rate'); });

test('WFDB: headers, 12-bit samples either side of zero, and notes with long gaps and words', () => {
  const h = readHeader('x 2 360 4\nx.dat 212 200(1024)/mV 11 1024 0 0 0 MLII\nx.dat 212 400 12 0 0 0 0 V1\n');
  assert.deepEqual(h.signals.map((s) => [s.name, s.gain, s.zero]), [['MLII', 200, 1024], ['V1', 400, 0]]);
  const pair = (a: number, b: number) => { const [x, y] = [a & 4095, b & 4095]; return [x & 255, (x >> 8) | ((y >> 8) << 4), y & 255]; };
  assert.deepEqual(readSamples(h, Uint8Array.from([...pair(1224, -400), ...pair(1024, 0), ...pair(824, 400), ...pair(1024, 0)]), 0, 3 / 360), [[1000, 0, -1000], [-1000, 0, 1000]]);
  const word = (code: number, n: number) => { const w = (code << 10) | n; return [w & 255, w >> 8]; };
  const n = readNotes(Uint8Array.from([...word(1, 360), ...word(59, 0), 1, 0, 0, 0, ...word(28, 0), ...word(63, 3), 40, 86, 70, 0, ...word(5, 720), 0, 0]), 360);
  assert.deepEqual(n.map((x) => [x.code, x.text]), [['N', ''], ['+', '(VF'], ['V', '']]); assert.equal(n[0]!.at, 1); assert.ok(Math.abs(n[2]!.at - n[1]!.at - 2) < 1e-9); assert.equal(Math.round((n[1]!.at - 1) * 360), 65536);
});
test('text and arrows: words are wanted, a size over nought, and only a line has a head', () => {
  const c = load('ct-subdural'), so = (m: object) => wrong({ ...c, marks: [{ id: 'x', ...m }] }).join(); assert.equal(so({ shape: 'text', at: [0.5, 0.5], text: 'RV\nand LV', size: 0.05, turn: 20 }), ''); assert.match(so({ shape: 'text', at: [0.5, 0.5], text: ' ', size: 0.05 }), /write something/); assert.match(so({ shape: 'text', at: [0.5, 0.5], text: 'RV', size: 0 }), /size/);
  assert.equal(so({ shape: 'line', points: [[0, 0], [1, 1]], heads: 'both' }), ''); assert.match(so({ shape: 'area', points: [[0, 0], [1, 1], [0, 1]], heads: 'end' }), /heads/); assert.match(so({ shape: 'line', points: [[0, 0], [1, 1]], heads: 'left' }), /heads/);
});
test('something on a clip can be there for only some of it; on a picture, there’s no such thing', () => {
  const put = (frames: unknown, id = 'aaa', more = {}) => { const x = load(id); x.marks.push({ id: 'new', shape: 'box', from: [0.1, 0.1], to: [0.2, 0.2], ...(frames !== undefined && { frames }), ...more }); return wrong(x).join(); };
  assert.equal(put([3, 9]), ''); assert.equal(put([3, 3]), ''); assert.notEqual(put([9, 3]), ''); assert.notEqual(put([3, 99]), ''); assert.notEqual(put([3, 9], 'ct-subdural'), ''); assert.equal(put(undefined, 'ct-subdural', { line: 'none', fill: true }), '');
});
