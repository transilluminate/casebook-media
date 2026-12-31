/** A made-up clip that beats, as an item to work on, and what tests of clips do with it. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GifWriter } from 'omggif';
import { readItem } from '../../format/store.ts';

export const AT = '.cache/e2e/items/pulse', ONCE = 8, T = 30, W = 200, H = 150;
/** A clip that beats every eight frames: a speckled disc going up and down. */
const pulse = () => {
  const buf = Buffer.alloc(W * H * T * 2), g = new GifWriter(buf, W, H, { loop: 0, palette: Array.from({ length: 256 }, (_, i) => i * 0x10101) }), grain = (x: number, y: number) => { const s = Math.sin(Math.floor(x / 4) * 12.9898 + Math.floor(y / 4) * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let f = 0; f < T; f++) { const a = (2 * Math.PI * f) / ONCE, y = 75 + 14 * Math.sin(a) + 5 * Math.sin(2 * a); g.addFrame(0, 0, W, H, Array.from({ length: W * H }, (_, k) => { const i = k % W, j = Math.floor(k / W), on = Math.hypot(i - 100, j - y) < 32; return Math.floor(on ? 150 + 90 * grain(i, j - y) : 20 + 25 * grain(i + 500, j)); }), { delay: 10 }); }
  return buf.subarray(0, g.end());
};
/** Where the disc's middle is, down from the top. */
export const middle = (f: number) => { const a = (2 * Math.PI * f) / ONCE; return 75 + 14 * Math.sin(a) + 5 * Math.sin(2 * a); };
export const gif = pulse(), was = JSON.parse(fs.readFileSync('items/aaa/item.json', 'utf8')), { view: _, ...bare } = was;
const errors: string[] = [];
/** To be called at the top of a file of tests. */
export function beating() {
test.beforeEach(({ page }) => {
  fs.rmSync(AT, { recursive: true, force: true }); fs.mkdirSync(AT, { recursive: true }); fs.writeFileSync(`${AT}/source.gif`, gif); fs.writeFileSync(`${AT}/tracks.json`, JSON.stringify({ for: '', paths: {} }));
  fs.writeFileSync(`${AT}/item.json`, JSON.stringify({ ...bare, id: 'pulse', title: 'Something beating', checked: null, media: { file: 'source.gif', sha256: createHash('sha256').update(gif).digest('hex'), width: W, height: H, frames: T, fps: 10 }, derived: { tracks: 'tracks.json' }, marks: [] }));
  errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => { fs.rmSync(AT, { recursive: true, force: true }); expect(errors).toEqual([]); });
}
export const disk = () => { const r = readItem(AT); expect(r.problems).toEqual([]); return r.item as any; };
export const saved = async (page: Page) => { await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible({ timeout: 6000 }); return disk(); };
export const wcag = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }), at = (page: Page) => page.locator('.timeline__at'), where = (page: Page) => page.locator('.stage__marks .chosen path').first().getAttribute('d');
export const open = async (page: Page) => { await page.goto('/#pulse'); await expect(page.locator('.timeline')).toBeVisible(); };
export const drag = async (page: Page, a: [number, number], b: [number, number]) => { const r = (await page.locator('.stage__marks').boundingBox())!, px = ([x, y]: [number, number]) => [r.x + x * r.width, r.y + y * r.height] as const; await page.mouse.move(...px(a)); await page.mouse.down(); await page.mouse.move(...px([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...px(b)); await page.mouse.up(); };
