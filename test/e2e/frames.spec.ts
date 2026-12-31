import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { all } from '../../format/tree.ts';
import { calm } from './calm.ts';

const kept = () => all(JSON.parse(fs.readFileSync('.cache/e2e/items/aaa/item.json', 'utf8')).marks) as any[], button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const to = (page: Page, f: number) => page.getByLabel('Frame', { exact: true }).fill(String(f - 1)), there = (page: Page) => page.locator('.stage__marks [data-id=spine]'), open = async (page: Page) => { await page.goto('/#aaa'); await button(page, 'Pause').click(); await page.locator('.row__main').filter({ hasText: 'Spine' }).click(); };
/** It's kept once there's a pause. */
const saved = (id: string, frames: unknown) => expect.poll(() => kept().find((m) => m.id === id).frames, { timeout: 8000 }).toEqual(frames);

test('something that’s only there for part of a clip: from here, to here, and back to all of it', async ({ page }) => {
  await open(page); await expect(button(page, 'All')).toHaveAttribute('aria-pressed', 'true'); await to(page, 23); await button(page, 'From here').click(); await to(page, 31); await button(page, 'To here').click(); await wcag(page);
  await saved('spine', [22, 30]);
  for (const [f, n] of [[22, 0], [23, 1], [31, 1], [32, 0]] as const) { await to(page, f); await expect(there(page)).toHaveCount(n); } await expect(page.locator('.stage__marks [data-id]').first()).toBeAttached();
  // Off its frames it can't be nudged unseen, and it's still chosen, to bring it back.
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Alt+ArrowLeft'); await expect(page.getByRole('status')).toHaveText('It isn’t on this frame.'); await wcag(page);
  // Before where it starts, To here moves the start too: it's never nowhere.
  await to(page, 10); await button(page, 'To here').click(); await expect(there(page)).toHaveCount(1); await saved('spine', [0, 9]);
  await button(page, 'All').click(); await saved('spine', undefined);
});
test('or by the ends of it on the strip, dragged or by keyboard, undone in one go', async ({ page }) => {
  await open(page); const from = page.getByRole('slider', { name: 'On show from' }), until = page.getByRole('slider', { name: 'On show until' }), r = (await page.locator('.timeline__strip canvas').boundingBox())!, b = (await from.boundingBox())!;
  await page.mouse.move(b.x + b.width - 5, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.3, b.y + 5, { steps: 5 }); await page.mouse.move(r.x + r.width * 0.5, b.y + 5, { steps: 5 }); await page.mouse.up(); await expect(from).toHaveAttribute('aria-valuetext', /Frame (20|21)$/);
  await until.focus(); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft'); await expect(until).toHaveAttribute('aria-valuetext', 'Frame 37'); await button(page, 'Undo').click(); await expect(button(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  // With nothing chosen there's nothing to set.
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await expect(from).toHaveCount(0);
});
test('deleting it is from the whole clip, and it says so', async ({ page }) => { await open(page); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Delete'); await expect(page.getByRole('status')).toHaveText('Gone from every frame.'); await button(page, 'Undo').click(); await expect(there(page)).toHaveCount(1); });
test('choosing one of a few never moves the rest', async ({ page }) => {
  await page.goto('/'); const s = page.locator('.segmented').first(), size = async () => JSON.stringify([await s.boundingBox(), ...await s.locator('label').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().x))]), was = await size();
  for (const name of ['ECGs', 'Images', 'Clips', 'Everything']) { await page.getByRole('radio', { name }).check(); expect(await size(), name).toBe(was); }
});
test('what’s said is over the picture only for a moment, and never in the way of it', async ({ page }) => {
  await page.goto('/#ct-subdural'); const say = page.locator('.say'), frame = (await page.locator('.stage-frame').boundingBox())!, stage = (await page.locator('.stage').boundingBox())!; expect(stage.height).toBeCloseTo(frame.height, 0); await expect(say).toHaveCSS('opacity', '0');
  await button(page, 'Box').click(); await expect(say).toHaveCSS('opacity', '1'); await expect(say).toHaveCSS('pointer-events', 'none'); await expect(say).toHaveCSS('opacity', '0', { timeout: 8000 }); await expect(page.getByRole('status')).not.toHaveText('');
});
