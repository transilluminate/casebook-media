import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { all } from '../../format/tree.ts';
import { AT, H, T, W, at, beating, button, drag, middle, open, saved, wcag } from './pulse.ts';

// Ovals, boxes and points that move with a clip; numbers that don't dart about; and getting closer with the pointer on a mark.
beating();
const tool = (page: Page, name: string) => page.getByRole('group', { name: 'Tools' }).getByRole('button', { name }).click(), playing = (page: Page) => page.getByLabel('As the clip plays');
/** Trimmed to a beat, and stopped at its first frame. */
const beat = async (page: Page) => { await open(page); await button(page, 'Trim').click(); await button(page, 'Done').click(); await button(page, 'Pause').click(); const [first] = (await saved(page)).view.trim as [number, number]; const to = async (n: number) => { await page.getByRole('slider', { name: 'Frame', exact: true }).fill(String(first + n)); await expect(at(page)).toHaveText(`${n + 1} / 8`); }; await to(0); return { first, to }; };
/** The box of what's chosen, in fractions of the picture. */
const box = (page: Page) => page.locator('.stage__marks .chosen path').first().evaluate((p: SVGPathElement) => { const b = p.getBBox(); return [b.x / 200, b.y / 150, (b.x + b.width) / 200, (b.y + b.height) / 150]; });
const near = (a: number[], b: number[], digits = 2) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, digits));

test('an oval goes where it’s put, and changes size, frame by frame; or stays the same throughout; or follows', async ({ page }) => {
  const { first, to } = await beat(page); await tool(page, 'Oval'); await drag(page, [0.3, 0.2], [0.5, 0.5]); await expect(playing(page)).toHaveValue('still'); await expect(page.getByRole('status')).toHaveText('Step to another frame and move it there.');
  const small = await box(page); await to(4); near(await box(page), small); await drag(page, [0.5, 0.5], [0.7, 0.8]); await expect(page.locator('.timeline__key')).toHaveCount(2); const big = await box(page); near(big, [0.3, 0.2, 0.7, 0.8]);
  // Halfway there on the way, and on the way back.
  for (const n of [2, 6]) { await to(n); near(await box(page), small.map((v, i) => (v + big[i]!) / 2)); } await expect(page.locator('.stage__marks g[opacity]')).toHaveCount(1); await wcag(page);
  let s = all((await saved(page)).marks)[0] as any; expect(s).toMatchObject({ shape: 'ellipse', moves: 'still', ...s.keys[first] }); expect(Object.keys(s.keys)).toEqual([String(first), String(first + 4)]); expect(JSON.parse(fs.readFileSync(`${AT}/tracks.json`, 'utf8')).places.ellipse).toHaveLength(T);
  await page.reload(); await expect(page.locator('.timeline')).toBeVisible(); await button(page, 'Pause').click(); await to(2); await page.locator('.row').first().click(); near(await box(page), small.map((v, i) => (v + big[i]!) / 2));
  // Another of it is as far away on every frame.
  await button(page, 'Duplicate').click(); const [, twin] = all((await saved(page)).marks) as any[]; for (const f of [first, first + 4]) expect(twin.keys[f].at[0] - s.keys[f].at[0]).toBeCloseTo(12 / 600, 3); expect(twin.keys[first + 4].at[1]).toBe(s.keys[first + 4].at[1]); await button(page, 'Undo').click();
  // Kept still, it's moved on every frame at once.
  await to(4); await page.locator('.row').first().click(); await playing(page).selectOption('stay'); await expect(page.locator('.timeline__key')).toHaveCount(0); await drag(page, [0.5, 0.5], [0.6, 0.5]); const now = await box(page); await to(1); near(await box(page), now); s = all((await saved(page)).marks)[0]; expect(s.keys).toBeUndefined(); expect(s.moves).toBeUndefined();
});
test('a box, an oval and a point go with what’s under them, in one piece', async ({ page }) => {
  const { first, to } = await beat(page), y = middle(first) / H, r = 32;
  await tool(page, 'Oval'); await drag(page, [0.5 - r / W, y - r / H], [0.5 + r / W, y + r / H]); await playing(page).selectOption('whole'); await tool(page, 'Box'); await drag(page, [0.42, y - 0.1], [0.58, y + 0.1]); await playing(page).selectOption('whole'); await tool(page, 'Point'); const b = (await page.locator('.stage__marks').boundingBox())!; await page.mouse.click(b.x + b.width / 2, b.y + b.height * y); await playing(page).selectOption('whole');
  await saved(page); const { places } = JSON.parse(fs.readFileSync(`${AT}/tracks.json`, 'utf8')); for (let f = first; f < first + 8; f++) { const down = middle(f); expect(Math.abs(places.ellipse[f].at[1] * H - down)).toBeLessThan(3); expect(places.ellipse[f].r[0] * W).toBeCloseTo(r, -1); expect(Math.abs(((places.box[f].from[1] + places.box[f].to[1]) / 2) * H - down)).toBeLessThan(3); expect(Math.abs(places.point[f].at[1] * H - down)).toBeLessThan(3); }
  await to(5); await expect(page.locator('.stage__marks .chosen')).toHaveAttribute('data-id', 'point');
});
test('an oval that moves is made points of, and still moves; one that follows and bends is an outline', async ({ page }) => {
  const { first, to } = await beat(page); await tool(page, 'Oval'); await drag(page, [0.3, 0.2], [0.5, 0.5]); await to(4); await drag(page, [0.4, 0.35], [0.6, 0.55]); const there = await box(page); await button(page, 'Points').click(); near(await box(page), there); await expect(page.locator('.timeline__key')).toHaveCount(2); await expect(playing(page)).toHaveValue('still'); await expect(page.locator('.grip')).toHaveCount(10);
  await to(0); near(await box(page), [0.3, 0.2, 0.5, 0.5]); let s = all((await saved(page)).marks)[0] as any; expect(s).toMatchObject({ shape: 'outline', closed: true, moves: 'still' }); expect(s.at).toBeUndefined();
  // And what was drawn to stay put can be set going.
  await playing(page).selectOption('stay'); s = all((await saved(page)).marks)[0]; expect(s).toMatchObject({ shape: 'area', smooth: true }); expect(s.points).toHaveLength(10); near(await box(page), [0.3, 0.2, 0.5, 0.5]); await playing(page).selectOption('bend'); s = all((await saved(page)).marks)[0]; expect(s).toMatchObject({ shape: 'outline', moves: 'bend' }); expect(Object.keys(s.keys)).toEqual([String(first)]); await wcag(page);
  await tool(page, 'Box'); await drag(page, [0.6, 0.6], [0.9, 0.9]); await playing(page).selectOption('bend'); near(await box(page), [0.6, 0.6, 0.9, 0.9], 1); await expect(playing(page)).toHaveValue('bend');
});
test('a number stays where it is as the shape it’s on changes, and a point’s number is in its pin', async ({ page }) => {
  const { first, to } = await beat(page); const i = JSON.parse(fs.readFileSync(`${AT}/item.json`, 'utf8'));
  // Taller and thinner, then shorter and wider, so that the top of it is all over the place.
  const round = (rx: number, ry: number, lean: number) => Array.from({ length: 10 }, (_, k) => [0.5 + rx * Math.cos((k * Math.PI) / 5), 0.5 + ry * Math.sin((k * Math.PI) / 5) + (k < 5 ? lean : -lean)]);
  i.marks = [{ id: 'atrium', shape: 'outline', closed: true, moves: 'still', label: 'Atrium', keys: Object.fromEntries(Array.from({ length: 8 }, (_, k) => [first + k, k % 2 ? round(0.3, 0.2, 0.02) : round(0.26, 0.26, -0.02)])) }, { id: 'spot', shape: 'point', label: 'Spot', at: [0.985, 0.02] }]; fs.writeFileSync(`${AT}/item.json`, JSON.stringify(i));
  await page.reload(); await expect(page.locator('.timeline')).toBeVisible(); await button(page, 'Pause').click(); const seen = new Set<string>(); for (let n = 0; n < 8; n++) { await to(n); seen.add((await page.locator('[data-id=atrium] .badge circle').evaluate((c) => `${c.getAttribute('cx')} ${c.getAttribute('cy')}`))); } expect(seen.size).toBe(1);
  // In the corner it leans the other way, to stay in sight.
  const pin = page.locator('[data-id=spot]'); await expect(pin.locator('.badge')).toHaveText('2'); const c = (await pin.locator('.badge circle').boundingBox())!, view = (await page.locator('.stage__marks').boundingBox())!; expect(c.x).toBeGreaterThan(view.x); expect(c.x + c.width).toBeLessThan(view.x + view.width * 0.985); expect(c.y).toBeGreaterThan(view.y + view.height * 0.02);
});
test('a pinch is as good over a mark as over the picture, playing or not', async ({ page }) => {
  await beat(page); await tool(page, 'Oval'); await drag(page, [0.3, 0.3], [0.7, 0.7]); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape');
  const r = (await page.locator('.stage__marks').boundingBox())!, x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2), over = () => page.evaluate(([a, b]) => { const e = document.elementFromPoint(a!, b!)!, w = window as unknown as { was?: Element }, same = w.was === e; w.was = e; return `${e.nodeName} ${e.closest('[data-id]')?.getAttribute('data-id')} ${same}`; }, [x, y]), size = page.locator('.bar__size');
  await page.mouse.move(x, y); expect(await over()).toMatch(/^path ellipse/); await page.keyboard.down('Control'); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -10); await page.waitForTimeout(20); expect(await over()).toBe('path ellipse true'); } await page.keyboard.up('Control'); await expect(size).toHaveText('223%');
  await button(page, 'Play').click(); await page.mouse.move(x, y); await over(); await page.waitForTimeout(500); expect(await over()).toBe('path ellipse true'); await button(page, 'Pause').click(); await page.keyboard.press('0'); await expect(size).toHaveText('100%');
  // A browser gives all of a pinch, or of a scroll, to whatever it began on, even if that has since gone from the page.
  for (const kind of ['wheel', 'gesture']) {
    await page.evaluate(async ([a, b, kind]) => { const e = document.elementFromPoint(a, b)!, at = { bubbles: true, cancelable: true, clientX: a, clientY: b }, send = (type: string, scale: number) => e.dispatchEvent(kind === 'wheel' ? new WheelEvent('wheel', { ...at, ctrlKey: true, deltaY: -10 }) : Object.assign(new Event(type, at), { scale, clientX: a, clientY: b })); if (kind === 'gesture') send('gesturestart', 1); for (let i = 1; i <= 8; i++) { send('gesturechange', 1 + i / 8); await new Promise((ok) => setTimeout(ok, 30)); } }, [x, y, kind] as [number, number, string]);
    await expect(size).toHaveText(kind === 'wheel' ? '223%' : '200%'); await page.keyboard.press('0'); await expect(size).toHaveText('100%');
  }
});
