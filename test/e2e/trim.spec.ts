import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { all } from '../../format/tree.ts';
import { AT, H, ONCE, T, W, at, beating, button, drag, gif, middle, open, saved, wcag, where } from './pulse.ts';

// Trimming a clip to a loop, stepping through it, and setting an arrow by hand frame by frame.
beating();
test('one beat is found, and kept; the file isn’t touched, and it can be undone', async ({ page }) => {
  await open(page); await button(page, 'Trim').click(); await expect(button(page, '1 beat')).toHaveAttribute('aria-pressed', 'true'); await expect(page.getByText('8 frames, 0.8 s')).toBeVisible(); await expect(page.locator('.trim__join')).toContainText('Loops smoothly'); await wcag(page);
  await button(page, '2 beats').click(); await expect(page.getByText('16 frames, 1.6 s')).toBeVisible(); await button(page, 'Cancel').click(); await expect(at(page)).toHaveText(/ \/ 30$/); await button(page, 'Trim').click(); await button(page, 'Done').click(); await expect(at(page)).toHaveText(/ \/ 8$/); await wcag(page);
  const { trim } = (await saved(page)).view; expect(trim[1] - trim[0]).toBe(7); expect(fs.readFileSync(`${AT}/source.gif`).equals(gif)).toBe(true);
  // It only ever plays those.
  const shown = new Set<string>(); for (let i = 0; i < 25; i++) { shown.add((await at(page).textContent())!); await page.waitForTimeout(60); } expect(shown.size).toBeGreaterThan(5); expect([...shown].every((s) => / \/ 8$/.test(s) && parseInt(s) <= 8)).toBe(true);
  await button(page, 'Undo').click(); await expect(at(page)).toHaveText(/ \/ 30$/); expect((await saved(page)).view).toBeUndefined();
  await page.reload(); await button(page, 'Trim').click(); await button(page, 'Whole clip').click(); await button(page, 'Done').click(); await expect(button(page, 'Undo')).toBeDisabled();
});
test('its ends are dragged, or moved by keyboard, and never cross; it says how well they meet', async ({ page }) => {
  await open(page); await button(page, 'Trim').click(); await button(page, 'Whole clip').click(); const first = page.getByRole('slider', { name: 'First frame' }), last = page.getByRole('slider', { name: 'Last frame' }), join = page.locator('.trim__join strong');
  const r = (await page.locator('.timeline__strip canvas').boundingBox())!, x = (f: number) => r.x + (r.width * f) / (T - 1), y = r.y + r.height / 2, pull = async (h: typeof first, f: number) => { const b = (await h.boundingBox())!; await page.mouse.move(b.x + b.width / 2, y); await page.mouse.down(); await page.mouse.move(x(f) - 20, y); await page.mouse.move(x(f), y); await page.mouse.up(); };
  await pull(first, 4); await expect(first).toHaveAttribute('aria-valuetext', 'Frame 5'); await expect(at(page)).toHaveText('5 / 30'); await pull(last, 6); await expect(last).toHaveAttribute('aria-valuetext', 'Frame 7'); await expect(join).not.toHaveText('Loops smoothly');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight'); await expect(last).toHaveAttribute('aria-valuetext', 'Frame 12'); await expect(join).toHaveText('Loops smoothly'); await expect(page.getByText('8 frames, 0.8 s')).toBeVisible();
  await first.focus(); await page.keyboard.press('End'); await expect(first).toHaveAttribute('aria-valuetext', 'Frame 11'); await page.keyboard.press('Home'); await expect(first).toHaveAttribute('aria-valuetext', 'Frame 1'); await page.keyboard.press('Enter'); await expect(at(page)).toHaveText('1 / 12'); expect((await saved(page)).view.trim).toEqual([0, 11]);
  await button(page, 'Trim').click(); await page.keyboard.press('Escape'); await expect(button(page, 'Trim')).toHaveAttribute('aria-pressed', 'false'); await expect(at(page)).toHaveText(/ \/ 12$/);
});
test('an arrow, set by hand here and there: the arrow keys step, it goes from one to the next and round, and where it was shows behind', async ({ page }) => {
  await open(page); await button(page, 'Trim').click(); await button(page, 'Done').click(); await button(page, 'Pause').click();
  await page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: 'Arrow' }).click(); await drag(page, [0.1, 0.1], [0.4, 0.3]); await expect(page.getByLabel('As the clip plays')).toHaveValue('still'); await expect(page.getByRole('status')).toHaveText('Step to another frame and move it there.'); await expect(button(page, 'Set on this frame')).toBeDisabled();
  const start = parseInt((await at(page).textContent())!), on = (n: number) => `${((start - 1 + n) % 8) + 1} / 8`, first = await where(page), ghost = page.locator('.stage__marks g[opacity] path').first();
  // Stepping leaves the arrow alone, chosen or not, and wherever the keyboard is.
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight'); await expect(at(page)).toHaveText(on(4)); expect(await where(page)).toBe(first); await expect(page.locator('.timeline__key')).toHaveCount(1); await expect(ghost).toHaveCount(1);
  await drag(page, [0.25, 0.2], [0.25, 0.6]); await expect(page.locator('.timeline__key')).toHaveCount(2); const down = await where(page); expect(down).not.toBe(first); await expect(ghost).not.toHaveAttribute('d', down!);
  const y = async () => Number(/^M[\d.]+ ([\d.]+)/.exec((await where(page))!)![1]), going: number[] = []; for (let i = 0; i < 8; i++) { await page.keyboard.press('ArrowRight'); going.push(await y()); } const top = going[3]!, low = going[7]!, step = (low - top) / 4;
  going.forEach((v, i) => expect(v).toBeCloseTo(top + step * [3, 2, 1, 0, 1, 2, 3, 4][i]!, 0)); await expect(at(page)).toHaveText(on(4));
  // Up and down go between those set by hand; with Alt, the arrow moves.
  await page.keyboard.press('ArrowDown'); await expect(at(page)).toHaveText(on(0)); expect(await where(page)).toBe(first); await page.keyboard.press('ArrowUp'); await expect(at(page)).toHaveText(on(4)); await page.keyboard.press('Alt+ArrowRight'); expect(await where(page)).not.toBe(down); await expect(at(page)).toHaveText(on(4)); await button(page, 'Undo').click();
  // One set by hand is let go of, and set again as it now is.
  const set = button(page, 'Set on this frame'); await expect(set).toHaveAttribute('aria-pressed', 'true'); await set.click(); await expect(page.locator('.timeline__key')).toHaveCount(1); expect(await where(page)).toBe(first); await set.click(); await expect(page.locator('.timeline__key')).toHaveCount(2); await wcag(page);
  await page.getByRole('button', { name: /^View, / }).click(); await page.getByLabel('Ghost of last frame').uncheck(); await page.keyboard.press('Escape'); await expect(ghost).toHaveCount(0); const kept = await saved(page), arrow = all(kept.marks)[0] as any; expect(arrow).toMatchObject({ moves: 'still', heads: 'end' }); expect(Object.keys(arrow.keys)).toHaveLength(2); expect(JSON.parse(fs.readFileSync(`${AT}/tracks.json`, 'utf8')).paths.arrow).toHaveLength(T);
});
test('an outline that’s followed meets itself where the clip goes round', async ({ page }) => {
  await open(page); await button(page, 'Trim').click(); await button(page, 'Done').click(); await button(page, 'Pause').click(); await page.locator('.stage__sheet').focus(); await button(page, 'Area').click(); const f = parseInt((await at(page).textContent())!) - 1, trim = (await saved(page)).view.trim as [number, number], a = (2 * Math.PI * (trim[0] + f)) / ONCE, y = (75 + 14 * Math.sin(a) + 5 * Math.sin(2 * a)) / H, r = (await page.locator('.stage__marks').boundingBox())!;
  for (let i = 0; i <= 24; i++) { const q = [r.x + r.width * (0.5 + 0.16 * Math.cos((i * Math.PI) / 12)), r.y + r.height * (y + 0.2133 * Math.sin((i * Math.PI) / 12))] as const; if (i) await page.mouse.move(...q); else { await page.mouse.move(...q); await page.mouse.down(); } } await page.mouse.up();
  await expect(page.getByLabel('As the clip plays')).toHaveValue('bend'); await saved(page); const p = JSON.parse(fs.readFileSync(`${AT}/tracks.json`, 'utf8')).paths.area as [number, number][][], mid = (k: number) => p[k]!.reduce((s, q) => s + q[1], 0) / p[k]!.length;
  for (let k = trim[0]; k <= trim[1]; k++) { const b = (2 * Math.PI * k) / ONCE; expect(Math.abs(mid(k) - (75 + 14 * Math.sin(b) + 5 * Math.sin(2 * b)))).toBeLessThan(3); }
});
test('the bar is one height on every page, and the way home is all of its corner', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); const high = async (to: string) => { await page.goto(`/#${to}`); await expect(page.locator(to === 'pulse' ? '.timeline' : '[aria-current=page]')).toBeVisible(); return (await page.locator('.bar').boundingBox())!.height; }, all = []; for (const to of ['', 'ecg', 'clip', 'add', 'pulse']) all.push(await high(to)); expect(new Set(all).size).toBe(1);
  await page.mouse.click(3, all[0]! - 5); await expect(page.getByRole('link', { name: 'Library', exact: true })).toHaveAttribute('aria-current', 'page'); await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeAttached(); await expect(page).toHaveTitle('Casebook Media');
});
