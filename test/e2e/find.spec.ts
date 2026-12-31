import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readItem } from '../../format/store.ts';
import { calm } from './calm.ts';

const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const jpg = fs.readFileSync('items/xray-hand/image.jpg'), NAME = (n: number) => `File:Made up (Radiopaedia 555-1 Axial ${n}).jpg`, open = { 'access-control-allow-origin': '*' };
/** Stands in for NC Commons, so nothing leaves this machine. Radiopaedia must never be asked for anything. */
async function wiki(page: Page, count: number, author = '[https://radiopaedia.org/users/a A Person]') {
  const off: string[] = [];
  await page.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => {
    const u = new URL(r.request().url()), q = u.searchParams; if (u.hostname !== 'nccommons.org') { off.push(u.href); return r.abort(); }
    if (u.pathname.startsWith('/m/')) return r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: open });
    const pages = Array.from({ length: count }, (_, i) => ({ title: NAME(i + 1), ns: 6, imageinfo: [{ url: `https://nccommons.org/m/${i + 1}.jpg`, width: 960, height: 1363, mime: 'image/jpeg' }] }));
    const query = q.get('list') === 'exturlusage' ? { exturlusage: count ? [{ title: NAME(1), url: 'https://radiopaedia.org/cases/made-up' }] : [] } : q.get('list') === 'allpages' ? { allpages: [{ title: 'Category:Radiopaedia case 555 Made up' }] } : q.get('generator') ? { pages }
      : { pages: [{ title: q.get('titles'), ns: 6, revisions: [{ slots: { main: { content: `* Modality: CT\n* Plane projection: Axial\n* Findings: The answer.\n|Source = https://radiopaedia.org/cases/made-up\n|Author = ${author}\n{{CC-BY-NC-SA-3.0}}` } } }] }] };
    return r.fulfill({ json: { query }, headers: open });
  });
  return off;
}
const paste = async (page: Page, text: string) => { await page.goto('/#add'); await page.getByLabel('Link', { exact: true }).focus(); await page.evaluate((t) => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text); };
const news = (page: Page) => page.getByRole('status', { name: 'Looking for pictures' });

test('a Radiopaedia link: its copies are found, one is chosen, stepped along from, and kept with its credit', async ({ page }) => {
  const off = await wiki(page, 40); await paste(page, 'https://radiopaedia.org/cases/made-up?lang=gb'); await expect(news(page)).toHaveText('40 pictures.');
  const all = page.locator('.finder__pictures button'); await expect(all).toHaveCount(12); await expect(all.first()).toHaveText('Picture 1'); await expect(all.last()).toHaveText('Picture 40'); await expect.poll(() => all.first().locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); await wcag(page); }
  await all.nth(5).press('Enter'); await expect(page.getByAltText('The picture you added')).toBeVisible(); const step = page.getByRole('group', { name: 'Step through the pictures' }); await expect(step).toContainText('19 of 40'); await step.getByRole('button', { name: 'Next' }).press('Enter'); await expect(step).toContainText('20 of 40'); await expect(step.getByRole('button', { name: 'Next' })).toBeFocused();
  await expect(page.getByLabel('Author')).toHaveValue('A Person'); await expect(page.getByLabel('rID')).toHaveValue('555'); await expect(page.getByLabel('Interpretation')).toHaveValue('The answer.'); await expect(page.getByLabel('Title')).toHaveValue('CT, axial'); await wcag(page);
  // Someone's own words outlast another step.
  await page.getByLabel('Title').fill('CT head, found by link'); await step.getByRole('button', { name: 'Previous' }).click(); await expect(step).toContainText('19 of 40'); await expect(news(page)).toHaveText(''); await expect(page.getByLabel('Title')).toHaveValue('CT head, found by link');
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.locator('.field__wrong')).toHaveCount(1); await expect(page.getByLabel(/no patient-identifiable information/)).toBeFocused(); await page.getByLabel(/no patient-identifiable information/).check(); await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByRole('button', { name: 'Area' })).toBeVisible();
  const { item, problems } = readItem('.cache/e2e/items/ct-head-found-by-link'); expect(problems).toEqual([]); expect(item!.source).toMatchObject({ site: 'radiopaedia', ref: '555', url: 'https://radiopaedia.org/cases/made-up', author: 'A Person' }); expect(item!.source.copy).toContain('File:Made_up_(Radiopaedia_555-1_Axial_19).jpg'); expect(item!.source.says).toBe('The answer.'); expect(item!.alt).toBe('The answer.'); expect(off).toEqual([]);
});
test('no copy, no author, or nowhere it can look: it says so, and the picture can still be added by hand', async ({ page }) => {
  await wiki(page, 0); await paste(page, 'https://radiopaedia.org/cases/not-there'); await expect(news(page)).toContainText('No copy of that case on NC Commons'); await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible(); await expect(page.getByRole('combobox', { name: 'Source' })).toHaveValue('radiopaedia');
  await page.getByLabel('Link', { exact: true }).fill('https://example.org/a-picture'); await page.getByRole('button', { name: 'Find', exact: true }).click(); await expect(news(page)).toContainText('Can’t search that site');
  await page.unrouteAll(); await wiki(page, 1, ''); await page.getByLabel('Link', { exact: true }).fill('https://radiopaedia.org/cases/made-up'); await page.getByRole('button', { name: 'Find', exact: true }).click(); await expect(page.getByAltText('The picture you added')).toBeVisible(); await expect(page.getByLabel('Author')).toHaveValue(''); await expect(page.getByPlaceholder('Not stated at source')).toBeVisible();
});
