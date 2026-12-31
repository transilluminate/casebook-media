import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { answerClip } from '../app/server.ts';
import { readItem, sha256 } from '../format/store.ts';
import { Atlas, creditIn, readMap, search } from '../from/atlas.ts';

const FILE = 'https://images.squarespace-cdn.com/content/v1/58118909e3df282037abfad7/', clip = (id: string, title: string, caption: string, name = 'image-asset.gif') => `<image:image><image:loc>${FILE}${id}/${name}</image:loc><image:title>Gallery - ${title}</image:title><image:caption>${caption}</image:caption></image:image>`, page = (at: string, inside: string) => `<url><loc>https://www.thepocusatlas.com/${at}</loc>${inside}</url>`;
const MAP = `<urlset>${page('pericardial-disease', clip('2-B', 'Tamponade', 'Seen in a parasternal long axis view. Dr. Ann Example - Somewhere Hospital') + clip('3-C', 'A still', 'No name here', 'still.png'))}${page('normal-cardiac-anatomy', clip('1-A', 'Normal PLAX', 'The right ventricle is on top &amp; the left below. Bea Person MBChB. Some Hospital.') + clip('1-A', 'Normal PLAX', 'The same again'))}${page('eye-things', clip('4-D', 'Eye', 'An eye, moving about'))}${page('nerve-blocks', clip('5-E', 'Block', 'x'))}</urlset>`;

test('its clips are read from its site map: moving ones, once each, normal hearts first', () => {
  const l = readMap(MAP); assert.deepEqual(l.map((c) => c.id), ['1-A', '2-B', '4-D']); assert.deepEqual([l[0]!.topic, l[1]!.topic, l[2]!.topic], ['Heart: normal', 'Heart: pericardium', 'Other']); assert.equal(l[0]!.says, 'The right ventricle is on top & the left below.'); assert.equal(l[0]!.page, 'https://www.thepocusatlas.com/normal-cardiac-anatomy');
});
test('who sent it in is told from what it shows, and left empty when it can’t be', () => {
  const by = (t: string, title = '') => { const c = creditIn(t, title); return [c.says, c.author]; };
  assert.deepEqual(by('A view with normal ejection fraction Nora Name MBChB. Division of Medicine, Big Hospital'), ['A view with normal ejection fraction', 'Nora Name MBChB. Division of Medicine, Big Hospital']);
  assert.deepEqual(by('Free fluid is seen. Contributor: Al Person, MD @alp'), ['Free fluid is seen.', 'Al Person, MD @alp']); assert.deepEqual(by('A clot is seen. Francisco Example'), ['A clot is seen.', 'Francisco Example']); assert.deepEqual(by('A round heart. Ann First and Dr. Bob Second - A Hospital.'), ['A round heart.', 'Ann First and Dr. Bob Second - A Hospital']);
  assert.deepEqual(by('Normal Aorta Long Axis Dan Person, DO, A Hospital', 'Normal Aorta Long Axis'), ['', 'Dan Person, DO, A Hospital']); assert.deepEqual(by('Dr. Who saw this patient after a week of being quite short of breath'), ['Dr. Who saw this patient after a week of being quite short of breath', '']);
});
test('found by every word, or another name for it, with those that have it in the title first', () => {
  const l = readMap(MAP), ids = (words: string, topic = '') => search(l, { words, topic }).map((c) => c.id); assert.deepEqual(ids(''), ['1-A', '2-B', '4-D']); assert.deepEqual(ids('plax'), ['1-A', '2-B']); assert.deepEqual(ids('Parasternal long'), ['1-A', '2-B']); assert.deepEqual(ids('tamponade psla'), ['2-B']); assert.deepEqual(ids('plax', 'Heart: pericardium'), ['2-B']); assert.deepEqual(ids('kidney'), []);
});
test('one is added with its credit and nothing given away, only once, only from here, and only with someone to credit', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'casebook-media-')), dir = path.join(root, 'atlas'), gif = fs.readFileSync(path.join(import.meta.dirname, '../items/aaa/source.gif')); fs.mkdirSync(dir); fs.mkdirSync(path.join(root, 'items')); fs.writeFileSync(path.join(dir, 'sitemap.xml'), MAP); for (const id of ['2-B', '4-D']) fs.writeFileSync(path.join(dir, `${sha256(id).slice(0, 24)}.gif`), gif);
  const atlas = new Atlas(dir), s = http.createServer((q, r) => void answerClip(root, atlas, q, r)); await new Promise<void>((d) => s.listen(0, '127.0.0.1', d)); const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`, add = (id: string, body = {}, headers: Record<string, string> = { origin: base, 'x-casebook-media': '1' }) => fetch(`${base}/__clip/add/${id}`, { method: 'POST', headers, body: JSON.stringify(body) });
  try {
    assert.equal((await add('2-B', {}, {})).status, 403); const one = await (await add('2-B')).json(); assert.equal(one.id, 'ultrasound-of-the-heart'); assert.equal(one.title, 'Ultrasound of the heart'); assert.doesNotMatch(`${one.title} ${one.alt}`, /tampon/i); assert.match(one.source.says, /^Tamponade\. Seen/); assert.deepEqual(one.credit.map((c: any) => c.text).join(''), 'Clip by Dr. Ann Example - Somewhere Hospital, The POCUS Atlas'); assert.deepEqual([one.media.width, one.media.height, one.media.frames, one.media.fps], [600, 450, 40, 10]);
    const kept = readItem(path.join(root, 'items', one.id)); assert.deepEqual(kept.problems, []); assert.equal((await (await add('2-B')).json()).id, one.id); assert.equal(fs.readdirSync(path.join(root, 'items')).length, 1);
    const none = await add('4-D'); assert.equal(none.status, 502); assert.match((await none.json()).error, /who contributed it/); assert.equal((await (await add('4-D', { author: ' Me ' })).json()).source.author, 'Me');
    const f = await (await fetch(`${base}/__clip/search?words=tamponade`)).json(); assert.equal(f.clips[0].here, one.id); assert.equal(f.clips[0].file, undefined); assert.deepEqual(f.topics[0], { name: 'Heart: normal', count: 1 }); assert.deepEqual(Buffer.from(await (await fetch(`${base}/__clip/gif/2-B`)).arrayBuffer()), gif); assert.equal((await fetch(`${base}/__clip/gif/9-Z`)).status, 502); assert.equal((await fetch(`${base}/__clip/gif/..%2f..`)).status, 404);
  } finally { s.closeAllConnections(); s.close(); }
});
