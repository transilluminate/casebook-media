import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { calm } from './calm.ts';

const signal = fs.readFileSync('items/ecg-af-fast/signal.json', 'utf8'), one = (id: number, here: string | null = null) => ({ id, age: 70, sex: 'F', says: { AFIB: 0 }, human: true, noisy: false, report: 'af', measures: { rate: id, pr: null, qrs: 80, qt: 340, qtc: 450 }, here });
/** PhysioNet's part, played by stand-ins: 60 ECGs, the third of them already in the library. */
const standIn = async (page: Page) => {
  const asked: string[] = [], all = Array.from({ length: 60 }, (_, i) => one(100 + i, i === 2 ? 'ecg-af-fast' : null));
  await page.route('**/__ecg/**', (r) => { const u = new URL(r.request().url()); asked.push(`${r.request().method()} ${u.pathname}${u.search}`);
    if (u.pathname.endsWith('/statements')) return r.fulfill({ json: [{ code: 'AFIB', name: 'atrial fibrillation', kind: 'rhythm', count: 1514 }, { code: 'NORM', name: 'normal ECG', kind: 'diagnosis', count: 9514 }] });
    if (u.pathname.endsWith('/search')) { const [lo] = (u.searchParams.get('rate') ?? '0-').split('-'), some = all.filter((e) => e.id >= Number(lo)), from = Number(u.searchParams.get('from')); return r.fulfill({ json: { total: some.length, ecgs: some.slice(from, from + 40) } }); }
    if (u.pathname.includes('/record/')) return r.fulfill({ contentType: 'application/json', body: signal });
    return r.fulfill({ contentType: 'application/json', body: fs.readFileSync('items/ecg-af-fast/item.json', 'utf8') }); });
  return asked;
};
test('find an ECG: narrow it, go through them with the arrow keys, and mark one up', async ({ page }) => {
  const asked = await standIn(page), errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/'); await page.getByRole('link', { name: 'Find an ECG' }).click(); await expect(page.getByRole('heading', { name: '60 ECGs' })).toBeVisible(); await expect(page.locator('.ecg-find__trace svg')).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]); }
  await page.getByLabel('Rate from').fill('110'); await expect(page.getByRole('heading', { name: '50 ECGs' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'ECG 110' })).toBeVisible();
  // Typing isn't moving on.
  await page.keyboard.press('ArrowRight'); await expect(page.getByRole('heading', { name: 'ECG 110' })).toBeVisible(); await page.getByRole('heading', { name: 'ECG 110' }).click(); await page.keyboard.press('ArrowDown'); await expect(page.getByRole('heading', { name: 'ECG 111' })).toBeVisible(); await page.keyboard.press('ArrowRight'); await expect(page.getByRole('heading', { name: 'ECG 112' })).toBeVisible(); await page.keyboard.press('ArrowUp'); await expect(page.getByRole('heading', { name: 'ECG 111' })).toBeVisible();
  // Down the list with the key held: it keeps up, and the page stays put.
  const top = await page.evaluate(() => scrollY); for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown'); await expect(page.getByRole('heading', { name: 'ECG 131' })).toBeVisible(); expect(await page.evaluate(() => scrollY)).toBe(top);
  await expect.poll(() => page.locator('.ecg-find__list').evaluate((l) => { const b = l.querySelector('[aria-current]')!.getBoundingClientRect(), r = l.getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom; })).toBe(true);
  await page.getByRole('button', { name: /^149/ }).click(); await page.getByRole('button', { name: 'Next' }).click(); await expect(page.getByRole('heading', { name: 'ECG 150' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark up' }).click(); await expect(page.locator('.stage__marks')).toBeVisible(); expect(asked).toContain('POST /__ecg/add/150');
  // Back where it was.
  await page.goBack(); await expect(page.getByLabel('Rate from')).toHaveValue('110'); expect(errors).toEqual([]);
});
test('one that’s here already is opened, not added twice; and no connection says so', async ({ page }) => {
  const asked = await standIn(page); await page.goto('/#ecg'); await page.getByRole('button', { name: /^102.*in library/ }).click(); await page.getByRole('button', { name: 'Open', exact: true }).click(); await expect(page).toHaveURL(/#ecg-af-fast$/); expect(asked.some((a) => a.startsWith('POST'))).toBe(false);
  await page.route('**/__ecg/**', (r) => r.fulfill({ status: 502, json: { error: 'There’s no connection to PhysioNet' } })); await page.goto('/#'); await page.reload(); await page.goto('/#ecg'); await expect(page.getByRole('alert')).toHaveText('There’s no connection to PhysioNet.');
});
