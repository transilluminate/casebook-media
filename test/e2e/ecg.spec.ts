import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { calm } from './calm.ts';

const signal = fs.readFileSync('items/ecg-af-fast/signal.json', 'utf8'), one = (id: number, here: string | null = null) => ({ id, age: 70, sex: 'F', says: { AFIB: 0 }, human: true, noisy: false, report: id === 101 ? 'vorhofflimmern/-flattern lagetyp normal    niederspannung 4.46      unbestÄtigter bericht' : 'af', measures: { rate: id, pr: null, qrs: 80, qt: 340, qtc: 450 }, here });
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
test('an arrow shows where it would go, goes where it’s let go, and is moved with the same tool, not covered by another', async ({ page }) => {
  await page.goto('/#an-ecg-rate-about-140'); const marks = page.locator('.stage__marks'); await expect(marks).toBeVisible(); await page.getByLabel('Rhythm strip (II)').check(); const rows = page.locator('.row__main'), had = await rows.count(), last = async () => Number(/([\d.]+) s$/.exec((await rows.last().textContent())!)![1]);
  await page.getByRole('button', { name: 'Arrow', exact: true }).click(); const r = (await marks.boundingBox())!, x = (t: number) => r.x + (r.width * (10 + t * 25)) / 260, y = r.y + r.height / 2, ghost = page.locator('.stage__marks > g[pointer-events=none]'), line = async () => { const b = (await ghost.locator('path').first().boundingBox())!; return b.x + b.width / 2; };
  await expect(ghost).toHaveCount(0); await page.mouse.move(x(2), y); await expect(ghost.locator('path')).toHaveCount(2); expect(Math.abs((await line()) - x(2))).toBeLessThan(1.5); expect(await rows.count()).toBe(had);
  // Held, it follows; let go, it's there.
  await page.mouse.down(); await page.mouse.move(x(3), y, { steps: 5 }); expect(Math.abs((await line()) - x(3))).toBeLessThan(1.5); await page.mouse.move(x(4), y); expect(await rows.count()).toBe(had); await page.mouse.up(); await expect(rows).toHaveCount(had + 1); expect(Math.abs((await last()) - 4)).toBeLessThan(0.02);
  // Straight onto the one there, with the tool still on: nothing's offered on top of it, and it's that one that moves.
  const a = (await page.locator('.stage__marks [data-id="arrow"] circle').first().boundingBox())!, at = [a.x + a.width / 2, a.y + a.height / 2] as const; await page.mouse.move(at[0] + 1, at[1]); await expect(ghost).toHaveCount(0); await page.mouse.move(...at); await page.mouse.down(); await page.mouse.move(at[0] + 20, at[1], { steps: 4 }); await expect(page.locator('.stage__marks > path')).toHaveCount(1); await page.mouse.move(at[0] + x(5) - x(4), at[1]); await page.mouse.up(); await expect(rows).toHaveCount(had + 1); expect(Math.abs((await last()) - 5)).toBeLessThan(0.02); await expect(page.locator('.stage__marks > path')).toHaveCount(0);
  // The tool's still on, for another.
  await page.mouse.click(x(7), y); await expect(rows).toHaveCount(had + 2);
});
test('over beats already found, a drawing tool’s pointer is the one it has everywhere else, and it draws there', async ({ page }) => {
  await page.goto('/#an-ecg-rate-about-140'); const marks = page.locator('.stage__marks'), rows = page.locator('.row__main'); await expect(marks).toBeVisible(); await page.getByLabel('Rhythm strip (II)').check();
  const r = (await marks.boundingBox())!, x = (t: number) => r.x + (r.width * (10 + t * 25)) / 260, y = r.y + r.height * 0.7, cursor = () => page.evaluate(([a, b]) => { const e = document.elementFromPoint(a!, b!)!; return [getComputedStyle(e).cursor, !!e.closest('[data-zone]')]; }, [x(3), y]), tool = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await tool('Beat detection'); await page.mouse.click(x(5), y); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await tool('Select'); const had = await rows.count(); expect(await cursor()).toEqual(['pointer', true]);
  for (const t of ['Box', 'Arrow', 'Beat detection']) { await tool(t); expect(await cursor(), t).toEqual(['crosshair', true]); }
  await tool('Box'); await page.mouse.move(x(3), y); await page.mouse.down(); await page.mouse.move(x(3.4), y + 20, { steps: 3 }); await page.mouse.up(); await expect(rows).toHaveCount(had + 1); await expect(rows.last()).toHaveText(/^Box, II, 3\.0/);
  // What the arrow tool moves rather than covers says so.
  await tool('Arrow'); await page.mouse.click(x(6), y); await page.keyboard.press('Escape'); await tool('Arrow'); expect(await marks.locator('[data-arrow]').last().evaluate((e) => getComputedStyle(e).cursor)).toBe('move');
});
test('a report in German has our guess at the English, and says so, with the original under it; one in English is left be', async ({ page }) => {
  await standIn(page); await page.goto('/#ecg'); const said = page.locator('.ecg-find__one'); await expect(said).toContainText('Original report: af'); await expect(said.locator('[lang]')).toHaveCount(0);
  await page.getByRole('button', { name: /^101/ }).click(); await expect(said).toContainText('Our best guess in English: Atrial fibrillation or flutter, normal axis, low voltage. Unconfirmed report.Original report:'); await expect(said.locator('[lang=de]')).toHaveText('vorhofflimmern/-flattern lagetyp normal niederspannung 4.46 unbestätigter bericht');
  await page.goto('/#ecg-first-degree-block'); await page.getByText('Source description').click(); await expect(page.locator('.about__says')).toContainText('Our best guess in English: Sinus rhythm, first-degree AV block, normal axis'); await expect(page.locator('.about__says [lang=de]')).toContainText('sinusrhythmus a-v block i');
});
