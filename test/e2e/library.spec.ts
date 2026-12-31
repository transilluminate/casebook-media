import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { APP } from '../ports.ts';
import { calm } from './calm.ts';

// What's in the library, and taking things out of it.
const errors: string[] = [], IDS = ['ct-subdural', 'xray-hip', 'ecg-af-fast', 'aaa', 'pvcs-two-shapes'], CASEBOOK = '.cache/casebook/content', at = (id: string) => `.cache/e2e/items/${id}`;
const put = (f: string, text: string) => { fs.mkdirSync(`${CASEBOOK}/${f}`.replace(/\/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(`${CASEBOOK}/${f}`, text); };
const reset = () => { fs.rmSync('.cache/casebook', { recursive: true, force: true }); for (const id of IDS) { fs.rmSync(at(id), { recursive: true, force: true }); fs.cpSync(`items/${id}`, at(id), { recursive: true }); } };
test.beforeEach(({ page }) => { reset(); errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => { expect(errors).toEqual([]); reset(); });
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const card = (page: Page, id: string) => page.locator('.cards > li').filter({ has: page.locator(`a[href="#${id}"]`) }), dialog = (page: Page) => page.locator('dialog[open]');

test('deleting asks first, then it’s gone from the page and the disk', async ({ page }) => {
  await page.goto('/'); const all = await page.locator('.cards > li').count(), bin = card(page, 'xray-hip').getByRole('button', { name: /^Delete / });
  await bin.click(); await expect(dialog(page)).toContainText('will go for good. This can’t be undone.'); await wcag(page);
  await dialog(page).getByRole('button', { name: 'Cancel' }).click(); await expect(bin).toBeFocused(); expect(fs.existsSync(at('xray-hip'))).toBe(true);
  await bin.click(); await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, 'xray-hip')).toHaveCount(0); await expect(page.locator('.found')).toBeFocused(); await expect(page.locator('.found')).toHaveText(new RegExp(`^Deleted “.+”\\. ${all - 1} items$`));
  expect(fs.existsSync(at('xray-hip'))).toBe(false); await page.reload(); await expect(page.locator('.cards > li')).toHaveCount(all - 1); await wcag(page);
});
test('one a case shows says so, and can’t be deleted, whatever asks; one Casebook only has a copy of can', async ({ page }) => {
  const sha = (id: string) => JSON.parse(fs.readFileSync(`${at(id)}/item.json`, 'utf8')).media.sha256;
  put('media/head/ct-subdural/media.yaml', `sha256: ${sha('ct-subdural')}`); put('media/ecg/ecg-af-fast/media.yaml', `sha256: ${sha('ecg-af-fast')}`); put('cases/a/fall/case.yaml', 'title: A fall on the ward'); put('cases/a/fall/case.ink', 'The scan. # image: ct-subdural');
  await page.goto('/'); await expect(card(page, 'ct-subdural')).toContainText('Used in Casebook: A fall on the ward'); await expect(card(page, 'ecg-af-fast')).toContainText('In Casebook, not used yet'); await expect(card(page, 'xray-hip')).not.toContainText('Casebook');
  await card(page, 'ct-subdural').getByRole('button', { name: /^Delete / }).click(); await expect(dialog(page).getByRole('listitem')).toHaveText(['A fall on the ward']); await expect(dialog(page).getByRole('button', { name: 'Delete' })).toHaveCount(0); await wcag(page); await dialog(page).getByRole('button', { name: 'Close' }).last().click();
  const r = await page.request.delete('/__items/ct-subdural', { headers: { origin: APP, 'x-casebook-media': '1' } }); expect(r.status()).toBe(409); expect((await r.json()).error).toBe('Casebook uses it in “A fall on the ward”');
  expect((await page.request.delete('/__items/ecg-af-fast', { headers: { origin: 'https://example.com', 'x-casebook-media': '1' } })).status()).toBe(403); expect(fs.existsSync(at('ct-subdural')) && fs.existsSync(at('ecg-af-fast'))).toBe(true);
  await card(page, 'ecg-af-fast').getByRole('button', { name: /^Delete / }).click(); await expect(dialog(page)).toContainText('Casebook keeps its own copy.'); await dialog(page).getByRole('button', { name: 'Delete' }).click(); await expect(card(page, 'ecg-af-fast')).toHaveCount(0);
});

test('an item goes into Casebook as it’s shown here, says when it has changed since, and is updated in the same place', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']); put('../scripts/lib/drawn.ts', ''); put('media/head/old/media.yaml', 'sha256: zzz'); const box = page.locator('.in-casebook'), read = (f: string) => fs.readFileSync(`${CASEBOOK}/media/${f}`, 'utf8');
  await page.goto('/#aaa'); await box.getByRole('button', { name: 'Put in Casebook' }).click(); await expect(box).toContainText('In no case yet. Up to date.'); await expect(box.getByRole('button', { name: /Casebook$/ })).toHaveCount(0); await wcag(page);
  await box.getByRole('button', { name: /^Copy the line/ }).click(); expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('# image: aaa');
  // Only what's shown goes: the frames that play, cropped, with giveaway words covered.
  const d = JSON.parse(read('clips/aaa/drawn.json')), item = JSON.parse(fs.readFileSync(`${at('aaa')}/item.json`, 'utf8')); expect(d.clip.frames).toBe(item.media.frames); expect(d.marks[Object.keys(d.marks)[0]!].svg).toHaveLength(item.media.frames); expect(d.view[2]).toBeCloseTo(item.view.crop[2] * item.media.width, 0);
  const seen = await page.evaluate(async ({ b64, clip }) => { const im = await createImageBitmap(await (await fetch(`data:image/webp;base64,${b64}`)).blob()), c = document.createElement('canvas'); [c.width, c.height] = [im.width, im.height]; const g = c.getContext('2d')!; g.drawImage(im, 0, 0); const w = im.width / clip.cols, h = im.height / Math.ceil(clip.frames / clip.cols), of = (x: number, y: number) => Math.max(...g.getImageData(w + x * w, y * h, 1, 1).data.slice(0, 3)); return { whole: [w, h], covered: of(0.05, 0.2), shown: Math.max(...Array.from({ length: 40 }, (_, i) => of(0.5, 0.1 + i / 60))) }; }, { b64: fs.readFileSync(`${CASEBOOK}/media/clips/aaa/clip.webp`).toString('base64'), clip: d.clip });
  expect(seen.whole.every(Number.isInteger)).toBe(true); expect(seen.covered).toBeLessThan(12); expect(seen.shown).toBeGreaterThan(80);
  // Changed here, so Casebook's is the older one. What a case asks is kept when it's updated.
  await page.getByLabel('Title').fill('Something else'); const update = box.getByRole('button', { name: 'Update Casebook' }); await expect(update).toBeVisible(); expect(read('clips/aaa/media.yaml')).not.toContain('Something else'); await update.click(); await expect(box).toContainText('Up to date.'); expect(read('clips/aaa/media.yaml')).toContain('title: Something else'); expect(JSON.parse(fs.readFileSync(`${at('aaa')}/item.json`, 'utf8')).title).toBe('Something else');
  // In more than one, it's counted, and each is listed.
  put('cases/b/chest/case.yaml', 'title: B chest'); put('cases/b/chest/case.ink', 'The clip. # image: aaa'); put('cases/a/belly/case.yaml', 'title: A belly'); put('cases/a/belly/case.ink', 'The clip. # image: aaa');
  await page.reload(); await expect(box).toContainText('Used in 2 cases. Up to date.'); await expect(box.getByRole('listitem')).toHaveText(['A belly', 'B chest']); await wcag(page); await page.goto('/'); await expect(card(page, 'aaa')).toContainText('Used in Casebook: 2 cases');
  await page.goto('/#pvcs-two-shapes'); await expect(box).toContainText('Casebook only shows 12-lead ECGs, from PTB-XL or open papers.'); await expect(box.getByRole('button')).toHaveCount(0);
  // One written by hand there is only replaced if asked, and a case's question about a mark that's gone stops it.
  const sha = JSON.parse(fs.readFileSync(`${at('ct-subdural')}/item.json`, 'utf8')).media.sha256; put('media/head/a-scan/media.yaml', `sha256: ${sha}\nfile: image.png\nlayers: [{ marks: [{ id: gone, label: A shadow }] }]\nspot: { find: [gone] }\n`); put('cases/a/fall/case.yaml', 'title: A fall'); put('cases/a/fall/case.ink', '# spot: a-scan');
  await page.goto('/#ct-subdural'); await expect(box).toContainText('Used in A fall.'); await expect(box).toContainText('Updating replaces them.'); await update.click(); await expect(box.getByRole('alert')).toHaveText('A case asks learners to find “A shadow”, and there’s no such mark here now.'); await wcag(page); errors.splice(0, errors.length, ...errors.filter((e) => !/409/.test(e)));
});
test('with no Casebook on the computer, nothing’s said of it; with one too old, it says so', async ({ page }) => {
  await page.goto('/#xray-hip'); await expect(page.getByLabel('Title')).toBeVisible(); await expect(page.locator('.in-casebook')).toHaveCount(0);
  put('media/head/old/media.yaml', 'sha256: zzz'); await page.reload(); await page.getByRole('button', { name: 'Put in Casebook' }).click(); await expect(page.locator('.in-casebook').getByRole('alert')).toHaveText('Your copy of Casebook is too old to show these. Update it first.'); errors.splice(0, errors.length, ...errors.filter((e) => !/409/.test(e)));
});
