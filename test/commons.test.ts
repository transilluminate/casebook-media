import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPictures, licenceOf, readDetails, readLink, sortOut, type Ask, type Link } from '../from/commons.ts';
import { broughtItem, missing } from '../from/sources.ts';
import { itemSchema } from '../format/schema.ts';

const file = (title: string, mime = 'image/jpeg') => ({ title: `File:${title}`, ns: 6, imageinfo: [{ url: `https://nccommons.org/m/${encodeURIComponent(title)}`, width: 512, height: 512, mime }] });
const TEXT = `{{Information
|Description = 
* Radiopaedia case ID: [https://radiopaedia.org/cases/made-up-1 555]
* Plane projection: Axial
* Aux modality: non-contrast
* Modality: CT
* Findings: A made-up finding.
|Source = [https://radiopaedia.org/cases/made-up-1 Made up]
|Author = [https://radiopaedia.org/users/a-person?lang=us A Person]
|Permission = http://creativecommons.org/licenses/by-nc-sa/3.0/
}}
{{CC-BY-NC-SA-3.0}}
{{PD-medical}}`;

test('what a link points at', () => {
  const is = (u: string, l: Link | null) => assert.deepEqual(readLink(u), l, u);
  is('https://radiopaedia.org/cases/subdural-drain-1?lang=gb', { by: 'address', slug: 'subdural-drain-1' }); is('https://radiopaedia.org/cases/some-case/studies/123', { by: 'address', slug: 'some-case' }); is('https://radiopaedia.org/cases/2764', { by: 'case', ref: '2764' });
  is('https://nccommons.org/wiki/Category:Radiopaedia_case_2764_Basal_ganglia_bleed', { by: 'category', wiki: 'nc', title: 'Category:Radiopaedia case 2764 Basal ganglia bleed' });
  is('https://nccommons.org/wiki/Category:X#/media/File:A_b_(1).jpg', { by: 'file', wiki: 'nc', title: 'File:A b (1).jpg' });
  is('https://nccommons.org/m/4/41/A_b_%28c%29.jpg', { by: 'file', wiki: 'nc', title: 'File:A b (c).jpg' });
  is('https://upload.wikimedia.org/wikipedia/commons/thumb/d/d0/A_b.jpg/220px-A_b.jpg', { by: 'file', wiki: 'wikimedia', title: 'File:A b.jpg' });
  is('https://commons.m.wikimedia.org/wiki/File:A_b.png', { by: 'file', wiki: 'wikimedia', title: 'File:A b.png' });
  assert.equal(readLink('https://radiopaedia.org/articles/pneumothorax')?.by, 'none'); assert.equal(readLink('https://nccommons.org/wiki/Main_Page')?.by, 'none');
  for (const u of ['https://example.org/x.jpg', 'https://nccommons.org.example.com/wiki/File:X.jpg', 'words', 'javascript:alert(1)']) is(u, null);
});
test('a case is sorted into its stacks, in number order, with odd ones together', () => {
  const s = sortOut([...[10, 2, 1].map((n) => file(`Made up (Radiopaedia 555-1 Axial ${n}).jpg`)), ...[1, 2].map((n) => file(`Made up (Radiopaedia 555-2 Axial ${n}).jpg`)), file('Made up (Radiopaedia 555-2 3D MRA 1).jpg'), file('Made up (Radiopaedia 555-1 1).ogv', 'video/ogg')]);
  assert.deepEqual(s.map((x) => [x.label, x.pictures.map((p) => p.name)]), [['Axial, scan 1', ['1', '2', '10']], ['Axial, scan 2', ['1', '2']], ['On their own', ['3D MRA']]]);
});
test('a Radiopaedia link finds that very case, not one whose address starts the same', async () => {
  const asked: string[] = [], how: Ask = async (_, q) => {
    asked.push(q.list ?? q.generator ?? 'other');
    if (q.list === 'exturlusage') return q.eucontinue ? { query: { exturlusage: [{ url: 'https://radiopaedia.org/cases/made-up?lang=us', title: 'File:Made up (Radiopaedia 555-1 Axial 1).jpg' }] } } : { query: { exturlusage: [{ url: 'https://radiopaedia.org/cases/made-up-2', title: 'File:Made up (Radiopaedia 9-1 Axial 1).jpg' }] }, continue: { eucontinue: 'x' } };
    if (q.list === 'allpages') { assert.equal(q.apprefix, 'Radiopaedia case 555 '); return { query: { allpages: [{ title: 'Category:Radiopaedia case 555 Made up' }] } }; }
    return { query: { pages: [file('Made up (Radiopaedia 555-1 Axial 1).jpg')] } };
  };
  const f = await findPictures(readLink('https://radiopaedia.org/cases/made-up') as any, how); assert.equal(f.name, 'Made up'); assert.equal(f.series.length, 1); assert.deepEqual(asked, ['exturlusage', 'exturlusage', 'allpages', 'categorymembers']);
  await assert.rejects(findPictures({ by: 'address', slug: 'nowhere' }, async () => ({ query: { exturlusage: [] } })), /No copy of that case/);
});
test('credit, licence and words come from its page, and make a well-formed item', () => {
  const d = readDetails('nc', 'File:Made up (Radiopaedia 555-1 Axial 1).jpg', TEXT); assert.deepEqual([d.site, d.url, d.ref, d.author, d.licence, d.title], ['radiopaedia', 'https://radiopaedia.org/cases/made-up-1', '555', 'A Person', 'CC BY-NC-SA 3.0', 'CT, axial, non-contrast']);
  assert.equal(d.says, 'A made-up finding.'); assert.equal(d.alt, d.says); assert.match(d.copy!, /^https:\/\/nccommons\.org\/wiki\/File:Made_up/); assert.doesNotMatch(d.title, /finding/); assert.deepEqual(missing(d), {});
  assert.equal(itemSchema.safeParse(broughtItem(d, { file: 'image.png', sha256: 'a'.repeat(64), width: 9, height: 9 }, 'x', '2026-12-30')).success, true);
  const w = readDetails('wikimedia', 'File:A b.jpg', '', { Artist: { value: '<a href="//x">N &amp; M</a> (<a>talk</a>)' }, LicenseShortName: { value: 'CC BY-SA 3.0' } }); assert.deepEqual([w.site, w.author, w.licence, w.url], ['wikimedia-commons', 'N & M', 'CC BY-SA 3.0', 'https://commons.wikimedia.org/wiki/File:A_b.jpg']);
});
test('a licence it isn’t sure of is refused, never guessed', () => {
  assert.equal(licenceOf('CC-BY-NC-SA-3.0'), 'CC BY-NC-SA 3.0'); assert.equal(licenceOf('CC0'), 'CC0 1.0'); assert.equal(licenceOf('CC BY 4.0'), 'CC BY 4.0');
  for (const x of ['CC BY-ND 4.0', 'CC BY-NC-ND 3.0', 'CC BY-SA 3.0 de', 'Public domain', 'PD-medical', '']) assert.equal(licenceOf(x), null, x);
  assert.throws(() => readDetails('nc', 'File:Made up (Radiopaedia 555-1 Axial 1).jpg', TEXT.replace('{{CC-BY-NC-SA-3.0}}', '')), /isn’t clear/); assert.throws(() => readDetails('nc', 'File:Made up (Radiopaedia 555-1 Axial 1).jpg', TEXT.replace('{{CC-BY-NC-SA-3.0}}', '{{CC-BY-4.0}}')), /isn’t the one Radiopaedia gives/);
  assert.throws(() => readDetails('wikimedia', 'File:A.jpg', '', { LicenseShortName: { value: 'Public domain' } }), /Public domain/);
});
