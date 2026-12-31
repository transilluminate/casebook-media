import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { GifReader } from 'omggif';
import { decode } from '../../draw/gif.js';
import { all } from '../../format/tree.ts';
import { AT, H, T, W, beating, button, disk, drag, gif, open, saved, wcag } from './pulse.ts';

// Pins turned by their tips; marks that get bigger with the picture; and clips redacted.
beating();
const tool = (page: Page, name: string) => page.getByRole('group', { name: 'Tools' }).getByRole('button', { name }).click(), px = async (page: Page, [x, y]: [number, number]) => { const r = (await page.locator('.stage__marks').boundingBox())!; return [r.x + x * r.width, r.y + y * r.height] as const; };
const frames = () => decode(GifReader as never, fs.readFileSync(`${AT}/source.gif`)).frames, was = decode(GifReader as never, gif).frames, sum = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** Whether each frame is painted inside a box, and just as it was outside another a little bigger. */
const patched = (boxes: (f: number) => [number, number, number, number], rgb: number[]) => { const now = frames(); expect(now).toHaveLength(T); now.forEach((d, f) => {
  const [l, t, r, b] = boxes(f); let missed = 0, spoiled = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, painted = rgb.every((v, i) => d[k + i] === v), same = [0, 1, 2].every((i) => d[k + i] === was[f]![k + i]); if (x >= l && x < r && y >= t && y < b && !painted) missed++; if ((x < l - 3 || x > r + 3 || y < t - 3 || y > b + 3) && !same) spoiled++; }
  expect([f, missed, spoiled]).toEqual([f, 0, 0]); }); };

test('a pin’s tip is dragged to its spot and round its head, turned by a number, and kept that way', async ({ page }) => {
  await open(page); await button(page, 'Pause').click(); await tool(page, 'Point'); await page.mouse.click(...await px(page, [0.5, 0.5])); const turn = page.getByLabel('Turn, in degrees'); await expect(turn).toHaveValue('45°');
  await drag(page, [0.5, 0.5], [0.6, 0.45]); let s = all((await saved(page)).marks)[0] as any; expect(s.at[0]).toBeCloseTo(0.6, 2); expect(s.at[1]).toBeCloseTo(0.45, 2); expect(s.lean).toBeGreaterThan(225); expect(s.lean).toBeLessThan(300); await expect(turn).toHaveValue(`${s.lean}°`);
  await turn.fill('90'); await turn.press('Enter'); s = all((await saved(page)).marks)[0]; expect(s.lean).toBe(90); expect(s.at[0]).toBeCloseTo(0.6, 2); await wcag(page);
  // Taken by its head, it goes as it is.
  await tool(page, 'Select'); const [x, y] = await px(page, s.at); await page.mouse.move(x + 14, y); await page.mouse.down(); await page.mouse.move(x + 34, y + 20, { steps: 3 }); await page.mouse.up(); await expect.poll(async () => (all(disk().marks)[0] as any).at[0], { timeout: 6000 }).toBeGreaterThan(s.at[0] + 0.01); expect((all(disk().marks)[0] as any).lean).toBe(90);
  await page.reload(); await page.locator('.row').first().click(); await expect(turn).toHaveValue('90°');
});
test('numbers get bigger with the picture, and what’s dragged doesn’t', async ({ page }) => {
  await open(page); await button(page, 'Pause').click(); await tool(page, 'Box'); await drag(page, [0.4, 0.4], [0.6, 0.6]); await page.getByLabel('Label', { exact: true }).fill('Something'); await expect(page.locator('.stage__marks .badge')).toHaveCount(1);
  const wide = (css: string) => page.locator(css).first().evaluate((e) => e.getBoundingClientRect().width), badge = await wide('.stage__marks .badge circle'), grip = await wide('.stage__marks .grip path');
  await page.getByRole('button', { name: /^View, / }).click(); await button(page, 'Bigger').click(); await button(page, 'Bigger').click(); await expect.poll(() => wide('.stage__marks .badge circle')).toBeCloseTo(badge * 2.25, 0); await expect.poll(() => wide('.stage__marks .grip path')).toBeCloseTo(grip, 0);
  for (let i = 0; i < 3; i++) { await button(page, 'Smaller').click(); } await expect.poll(() => wide('.stage__marks .badge circle')).toBeCloseTo(badge / 1.5, 0); await expect.poll(() => wide('.stage__marks .grip path')).toBeCloseTo(grip, 0);
});
test('a clip redacted: every frame of the file, whether it plays or not; nothing else changes, and nothing brings it back', async ({ page }) => {
  // As if it had come with a sheet of its frames, which would still show it.
  const i = JSON.parse(fs.readFileSync(`${AT}/item.json`, 'utf8')); fs.copyFileSync('items/aaa/frames.webp', `${AT}/frames.webp`); fs.writeFileSync(`${AT}/item.json`, JSON.stringify({ ...i, checked: { by: 'Someone', on: '2026-01-01' }, derived: { ...i.derived, sheet: { file: 'frames.webp', w: 300, h: 225, cols: 8 } } }));
  await open(page); await button(page, 'Trim').click(); await button(page, 'Done').click(); await button(page, 'Pause').click(); await tool(page, 'Area'); await drag(page, [0.7, 0.7], [0.9, 0.9]).catch(() => undefined); await page.keyboard.press('Escape'); await tool(page, 'Box'); await drag(page, [0.1, 0.1], [0.3, 0.3]);
  await saved(page); const kept = all(disk().marks).length; await button(page, 'Redact…').click(); await expect(page.locator('.details')).toContainText('This changes every frame of the file, and can’t be undone.'); await wcag(page);
  await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'White' }).click(); await expect(page.locator('.stage__marks > path')).toHaveAttribute('fill', '#ffffff'); await button(page, 'Cancel').click(); expect(sum(fs.readFileSync(`${AT}/source.gif`))).toBe(sum(gif));
  await button(page, 'Redact…').click(); await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'White' }).click(); await button(page, 'Redact for good').click(); await expect(page.getByRole('status')).toHaveText('Redacted.');
  const now = await saved(page); expect(now.media.sha256).toBe(sum(fs.readFileSync(`${AT}/source.gif`))); expect(now.checked).toBeNull(); expect(now.derived).toEqual({ tracks: 'tracks.json' }); expect(fs.existsSync(`${AT}/frames.webp`)).toBe(false); expect(all(now.marks)).toHaveLength(kept - 1); patched(() => [20, 15, 60, 45], [255, 255, 255]);
  // On the page, too: now, after undoing, and opened again.
  const seen = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.stage canvas'); if (!c) return null; const d = c.getContext('2d')!.getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.2), 1, 1).data; return [...d.slice(0, 3)]; });
  await expect.poll(seen).toEqual([255, 255, 255]); await button(page, 'Undo').click(); await expect(page.locator('.row')).toHaveCount(kept); await expect.poll(seen).toEqual([255, 255, 255]); expect((await saved(page)).media.sha256).toBe(now.media.sha256); patched(() => [20, 15, 60, 45], [255, 255, 255]);
  await page.getByRole('link', { name: 'Library' }).click(); await expect(page.locator('.cards')).toBeVisible(); await page.goto('/#pulse'); await expect.poll(seen).toEqual([255, 255, 255]); await page.reload(); await expect(page.locator('.timeline')).toBeVisible(); await expect.poll(seen).toEqual([255, 255, 255]);
});
test('something that moves is painted wherever it is', async ({ page }) => {
  await open(page); await button(page, 'Pause').click(); const i = JSON.parse(fs.readFileSync(`${AT}/item.json`, 'utf8')); i.marks = [{ id: 'name', shape: 'box', moves: 'still', from: [0.1, 0.1], to: [0.2, 0.2], keys: { 0: { from: [0.1, 0.1], to: [0.2, 0.2] }, 20: { from: [0.5, 0.1], to: [0.6, 0.2] } } }]; fs.writeFileSync(`${AT}/item.json`, JSON.stringify(i)); await page.reload(); await expect(page.locator('.timeline')).toBeVisible();
  await page.locator('.row').first().click(); await button(page, 'Redact…').click(); await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'White' }).click(); await button(page, 'Redact for good').click(); await expect(page.getByRole('status')).toHaveText('Redacted.'); await saved(page);
  const now = frames(), at = (f: number, x: number) => now[f]![(22 * W + Math.round(x * W)) * 4]; expect(at(0, 0.15)).toBe(255); expect(at(0, 0.55)).toBe(was[0]![(22 * W + 110) * 4]); expect(at(20, 0.55)).toBe(255); expect(at(20, 0.15)).toBe(was[20]![(22 * W + 30) * 4]); expect(at(10, 0.35)).toBe(255);
});
