import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readItem } from '../../format/store.ts';
import { all } from '../../format/tree.ts';
import { calm } from './calm.ts';

// What any drawing program does, done here the same way.
const disk = (id: string) => { const r = readItem(`.cache/e2e/items/${id}`); expect(r.problems).toEqual([]); return r.item as any; };
const errors: string[] = [];
test.beforeEach(({ page }) => { for (const id of ['ct-subdural', 'xray-hip']) { fs.rmSync(`.cache/e2e/items/${id}`, { recursive: true, force: true }); fs.cpSync(`items/${id}`, `.cache/e2e/items/${id}`, { recursive: true }); } errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => expect(errors).toEqual([]));
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
type Q = [number, number];
const open = async (page: Page, id: string) => { await page.goto(`/#${id}`); await expect(page.locator('.stage__marks')).toBeVisible(); await page.evaluate(() => document.fonts.ready.then(() => null)); };
const px = async (page: Page, [x, y]: Q): Promise<Q> => { const r = (await page.locator('.stage__marks').boundingBox())!; return [r.x + x * r.width, r.y + y * r.height]; };
const pull = async (page: Page, a: Q, b: Q, held: string[] = []) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); for (const k of held) await page.keyboard.down(k); await page.mouse.move(b[0], b[1] - 1); await page.mouse.move(...b); await page.mouse.up(); for (const k of held) await page.keyboard.up(k); };
const tool = (page: Page, name: string) => page.getByRole('group', { name: 'Tools' }).getByRole('button', { name, exact: true }).click(), what = (page: Page) => page.locator('.details__what'), rows = (page: Page) => page.locator('.row__main'), row = (page: Page, name: RegExp) => rows(page).filter({ hasText: name });
const shape = async (page: Page, t: string, a: Q, b: Q) => { await tool(page, t); await pull(page, await px(page, a), await px(page, b)); }, act = (page: Page, name: string) => page.locator('.details').getByRole('button', { name, exact: true });
const saved = async (page: Page, id = 'ct-subdural') => { await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible({ timeout: 6000 }); return disk(id); };
const grip = async (page: Page, n: number): Promise<Q> => { const r = (await page.locator('.stage__marks .grip').nth(n).locator('circle').first().boundingBox())!; return [r.x + r.width / 2, r.y + r.height / 2]; };
/** How big something's drawn, on screen. */
const size = (page: Page, id: string) => page.locator(`.stage__marks g[data-id="${id}"] path`).first().evaluate((e: SVGPathElement) => { const b = e.getBBox(), m = e.getScreenCTM()!; return { x: b.x * m.a + m.e, y: b.y * m.d + m.f, width: b.width * m.a, height: b.height * m.d }; });

test('turned by its handle, in steps with Shift; by typing; and back with undo', async ({ page }) => {
  await open(page, 'ct-subdural'); await shape(page, 'Box', [0.35, 0.4], [0.65, 0.5]); await expect(page.locator('.stage__marks .grip')).toHaveCount(9); await wcag(page); const turn = page.getByLabel('Turn, in degrees'), [x, y] = await px(page, [0.5, 0.45]), from = await grip(page, 8); expect(from[0]).toBeCloseTo(x, 0); expect(from[1]).toBeLessThan(y);
  const far = y - from[1], to = (deg: number): Q => [x + far * Math.sin((deg * Math.PI) / 180), y - far * Math.cos((deg * Math.PI) / 180)]; await pull(page, from, to(40)); await expect(turn).toHaveValue(/^(39|40|41)(\.\d)?°$/);
  await pull(page, await grip(page, 8), to(98), ['Shift']); await expect(turn).toHaveValue('105°'); await turn.fill('90'); await page.keyboard.press('Enter'); await expect(turn).toHaveValue('90°'); const box = await size(page, 'box'); expect(box.height).toBeGreaterThan(box.width); await page.getByRole('button', { name: 'Flip across' }).click(); await expect(turn).toHaveValue('270°');
  expect((await saved(page)).marks.at(-1)).toMatchObject({ shape: 'box', turn: 270 }); await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(turn).toHaveValue('90°'); await turn.fill('0'); await page.keyboard.press('Enter'); expect((await saved(page)).marks.at(-1).turn).toBeUndefined();
});
test('a rough box made into points, and its bottom splayed out; click for the whole, double-click for its points', async ({ page }) => {
  await open(page, 'ct-subdural'); await shape(page, 'Box', [0.4, 0.4], [0.6, 0.5]); await act(page, 'Points').click(); await expect(what(page)).toHaveText('Area'); await expect(page.locator('.stage__marks .grip')).toHaveCount(4);
  await pull(page, await px(page, [0.6, 0.5]), await px(page, [0.7, 0.52])); await pull(page, await px(page, [0.4, 0.5]), await px(page, [0.3, 0.52])); await wcag(page); const kept = (await saved(page)).marks.at(-1); expect(kept.shape).toBe('area'); [[0.4, 0.4], [0.6, 0.4], [0.7, 0.52], [0.3, 0.52]].forEach((q, i) => q.forEach((v, k) => expect(kept.points[i][k]).toBeCloseTo(v, 1)));
  // Escape is back to the box round it, still chosen; then, off it.
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await expect(page.locator('.stage__marks .grip')).toHaveCount(9); await expect(what(page)).toHaveText('Area'); await page.keyboard.press('Escape'); await expect(page.locator('.stage__marks .grip')).toHaveCount(0);
  // Bigger, from a corner: all of it, in proportion with Shift.
  await page.mouse.click(...await px(page, [0.5, 0.4])); const was = await size(page, 'box'); await pull(page, await px(page, [0.7, 0.52]), await px(page, [0.8, 0.52]), ['Shift']); const now = await size(page, 'box'); expect(now.width / was.width).toBeCloseTo(1.25, 1); expect(now.height / was.height).toBeCloseTo(now.width / was.width, 1);
  await page.keyboard.press('Escape'); await page.mouse.dblclick(...await px(page, [0.5, 0.4])); await expect(act(page, 'Points')).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('.stage__marks .grip')).toHaveCount(4); await page.mouse.dblclick(...await px(page, [0.5, 0.4])); await expect(what(page)).toHaveText('Area'); await expect(page.locator('.stage__marks .grip')).toHaveCount(5);
  // An oval has handles that keep it round.
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await shape(page, 'Oval', [0.4, 0.7], [0.6, 0.8]); const before = await size(page, 'ellipse'); await act(page, 'Points').click(); const after = await size(page, 'ellipse'); for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(after[k] - before[k])).toBeLessThan(2);
});
test('no dragging needed: two clicks make a box, and Shift makes it square', async ({ page }) => {
  await open(page, 'ct-subdural'); await tool(page, 'Box'); await page.mouse.click(...await px(page, [0.4, 0.4])); await expect(page.getByRole('status')).toHaveText('Click the opposite corner.'); await page.mouse.click(...await px(page, [0.6, 0.5])); await expect(what(page)).toHaveText('Box'); expect((await saved(page)).marks.at(-1).to[0]).toBeCloseTo(0.6, 2);
  await page.keyboard.press('Escape'); await tool(page, 'Oval'); const a = await px(page, [0.2, 0.7]); await pull(page, a, [a[0] + 120, a[1] + 50], ['Shift']); const o = await size(page, 'ellipse'); expect(o.width).toBeCloseTo(o.height, 0); expect(o.width).toBeCloseTo(120, 0);
  // One corner, then a change of mind.
  await tool(page, 'Box'); await page.mouse.click(...await px(page, [0.1, 0.1])); await page.keyboard.press('Escape'); await expect(page.getByRole('status')).not.toContainText('opposite'); await expect(row(page, /^Box/)).toHaveCount(1);
});
test('copies: dragged off with Alt, and by copy and paste, here and on another picture; all chosen at once', async ({ page }) => {
  await open(page, 'ct-subdural'); await shape(page, 'Box', [0.3, 0.4], [0.4, 0.45]); const top = await px(page, [0.35, 0.425]), n = await rows(page).count(), was = await size(page, 'box'); await pull(page, top, [top[0] + 90, top[1] + 40], ['Alt']); await expect(rows(page)).toHaveCount(n + 1); expect((await size(page, 'box')).x).toBeCloseTo(was.x, 0); expect((await size(page, 'box-2')).x - was.x).toBeCloseTo(90, 0); await expect(row(page, /^Box/).last()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+c'); await page.keyboard.press('ControlOrMeta+v'); await expect(rows(page)).toHaveCount(n + 2); expect((await size(page, 'box-3')).x).toBeGreaterThan((await size(page, 'box-2')).x); await page.keyboard.press('ControlOrMeta+x'); await expect(rows(page)).toHaveCount(n + 1); await saved(page);
  await page.getByRole('link', { name: 'Library', exact: true }).click(); await page.getByRole('link', { name: /hip/i }).first().click(); await expect(page.locator('.stage__marks')).toBeVisible(); await page.waitForTimeout(250); const had = await rows(page).count(); await page.keyboard.press('ControlOrMeta+v'); await expect(rows(page)).toHaveCount(had + 1); expect(all((await saved(page, 'xray-hip')).marks).at(-1)).toMatchObject({ shape: 'box' });
  // A picture's shape means nothing on an ECG.
  await page.getByRole('link', { name: 'Library', exact: true }).click(); await page.getByRole('link', { name: /rate about 105/ }).click(); await expect(page.locator('.stage__marks')).toBeVisible(); await page.waitForTimeout(250); const beats = await rows(page).count(); await page.keyboard.press('ControlOrMeta+v'); await expect(page.getByRole('status')).toHaveText('That can’t go on this one.'); await expect(rows(page)).toHaveCount(beats); await page.keyboard.press('ControlOrMeta+a'); await expect(what(page)).toHaveText(`${(await saved(page, 'ecg-af-fast')).marks.length} chosen`);
});
test('hidden and locked, from the list; and renamed with a double-click', async ({ page }) => {
  await open(page, 'ct-subdural'); await shape(page, 'Box', [0.3, 0.6], [0.7, 0.8]); const kept = (await saved(page)).marks, mark = page.locator('.stage__marks [data-id="box"]'); await page.getByRole('button', { name: 'Lock: Box' }).click(); await expect(page.locator('.stage__marks .grip')).toHaveCount(0); await expect(act(page, 'Unlock')).toBeVisible(); await wcag(page);
  // It can't be chosen or moved on the picture, nor deleted; what's done there goes to what's behind it.
  await page.keyboard.press('Delete'); await expect(page.getByRole('status')).toHaveText('It’s locked.'); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await page.mouse.click(...await px(page, [0.6, 0.6])); await expect(row(page, /^Box/)).toHaveAttribute('aria-pressed', 'false'); await page.getByRole('button', { name: 'Unlock: Box' }).click(); await page.mouse.click(...await px(page, [0.6, 0.6])); await expect(row(page, /^Box/)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Hide: Box' }).click(); await expect(mark).toHaveCount(0); expect((await saved(page)).marks).toEqual(kept); await page.getByRole('button', { name: 'Show: Box' }).click(); await expect(mark).toHaveCount(1);
  await row(page, /Midline shift/).dblclick(); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Shifted'); await expect(row(page, /^2Shifted$/)).toHaveCount(1);
});
test('the space bar moves the picture about, whatever the tool; what’s chosen is brought up to size; and a swipe never leaves the page', async ({ page }) => {
  await page.goto('/'); await open(page, 'ct-subdural'); const sheet = page.locator('.stage__marks'), pct = page.getByRole('button', { name: /^View, / }), fit = (await sheet.boundingBox())!; await row(page, /left lateral ventricle/).click(); await page.keyboard.press('Shift+Digit2'); await expect.poll(async () => parseInt((await pct.textContent())!)).toBeGreaterThan(200);
  const f = (await page.locator('.stage').boundingBox())!, c = (await page.locator('.stage__marks .chosen path').first().boundingBox())!; expect(Math.abs(c.x + c.width / 2 - f.x - f.width / 2)).toBeLessThan(20); expect(Math.abs(c.y + c.height / 2 - f.y - f.height / 2)).toBeLessThan(20);
  await tool(page, 'Box'); const a = (await sheet.boundingBox())!, n = await rows(page).count(), mid: Q = [f.x + f.width / 2, f.y + f.height / 2]; await page.keyboard.down(' '); await pull(page, mid, [mid[0] - 50, mid[1] + 30]); await page.keyboard.up(' '); const b = (await sheet.boundingBox())!; expect(b.x - a.x).toBeCloseTo(-50, 0); expect(b.y - a.y).toBeCloseTo(30, 0); await expect(rows(page)).toHaveCount(n); await expect(page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: 'Box', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Zoomed in, a sideways swipe scrolls it; at its end, or with nothing to scroll, it's stopped there. The list still scrolls up and down.
  const swipe = (sel: string, dx: number, dy = 0) => page.locator(sel).evaluate((e, [x, y]) => !e.dispatchEvent(new WheelEvent('wheel', { deltaX: x!, deltaY: y!, bubbles: true, cancelable: true })), [dx, dy]); expect(await swipe('.stage', -80)).toBe(false); await page.locator('.stage').evaluate((e) => { e.scrollLeft = 0; }); expect(await swipe('.stage', -80)).toBe(true); expect(await swipe('.tree', -80)).toBe(true); expect(await swipe('.tree', 0, 80)).toBe(false);
  await page.keyboard.press('Shift+Digit1'); await expect(pct).toHaveText('100%'); expect((await sheet.boundingBox())!.width).toBeCloseTo(fit.width, 0); expect(await swipe('.stage', -80)).toBe(true); expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX)).toBe('none');
});
test('the ring round the first setting is never cut off by the heading over it, even tabbed back to from further down', async ({ page }) => {
  await page.setViewportSize({ width: 1345, height: 600 }); await open(page, 'ct-subdural'); await row(page, /left lateral ventricle/).click(); const label = page.locator('#mark-label'), clear = async () => (await label.boundingBox())!.y - (await page.locator('.details .panel__head').boundingBox().then((b) => b!.y + b!.height));
  await label.focus(); expect(await clear()).toBeGreaterThanOrEqual(5);
  await page.locator('#mark-describe').focus(); await page.locator('.details').evaluate((e) => { e.scrollTop = e.scrollHeight; }); expect(await clear()).toBeLessThan(0); await page.keyboard.press('Shift+Tab'); await expect(label).toBeFocused(); expect(await clear()).toBeGreaterThanOrEqual(5);
});
