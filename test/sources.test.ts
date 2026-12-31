import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { itemSchema } from '../format/schema.ts';
import { broughtItem, missing, pictureSize, plainUrl, siteOf, type Brought } from '../from/sources.ts';

const xray: Brought = { site: 'radiopaedia', url: 'https://radiopaedia.org/cases/a-made-up-case?lang=gb#images', ref: '12345', author: 'A. Person', licence: 'CC BY-NC-SA 3.0', title: 'A chest X-ray', alt: 'A chest X-ray from the front.' };
const picture = { file: 'image.png', sha256: 'a'.repeat(64), width: 100, height: 80 };

test('a site is known by its own address, not by one that looks like it', () => {
  assert.equal(siteOf('https://radiopaedia.org/cases/x')?.id, 'radiopaedia'); assert.equal(siteOf('https://www.radiopaedia.org/cases/x')?.id, 'radiopaedia');
  assert.equal(siteOf('https://radiopaedia.org.example.com/cases/x')?.id, 'elsewhere');
  for (const x of ['', 'a chest X-ray', 'javascript:alert(1)', 'file:///etc/hosts']) assert.equal(siteOf(x), null, x);
});
test('an address keeps what finds the page and loses the rest', () => {
  assert.equal(plainUrl(xray.url), 'https://radiopaedia.org/cases/a-made-up-case');
  assert.equal(plainUrl('http://example.org/view?id=7&utm_source=x#top'), 'https://example.org/view?id=7');
});
test('a pasted picture makes a well-formed item with the site’s own credit', () => {
  assert.deepEqual(missing(xray), {}); const item = broughtItem(xray, picture, 'a-chest-x-ray', '2026-12-29');
  assert.equal(itemSchema.safeParse(item).success, true); assert.equal(item.checked, null);
  assert.equal(item.credit.map((c) => c.text).join(''), 'Image from a Radiopaedia.org case, courtesy of A. Person. rID: 12345');
});
test('nothing is kept until its credit is whole', () => {
  assert.deepEqual(missing({ ...xray, author: ' ', ref: 'abc' }), { author: 'Required', ref: 'Numbers only' });
  assert.deepEqual(missing({ ...xray, url: 'https://example.org/x' }), { url: 'Not a Radiopaedia address' });
  assert.deepEqual(missing({ ...xray, licence: 'CC BY 4.0' }), { licence: 'Not one this source gives' });
});
test('a picture is known by its own bytes', () => {
  const b = fs.readFileSync(path.join(import.meta.dirname, '../items/ct-subdural/image.png')); const s = pictureSize(b)!;
  assert.equal(s.type, 'png'); assert.ok(s.width > 100 && s.height > 100); assert.equal(pictureSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
});
