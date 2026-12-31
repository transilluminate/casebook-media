import crypto from 'node:crypto';
import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readItem } from '../../format/store.ts';
import { all, find } from '../../format/tree.ts';
import { calm } from './calm.ts';

const disk = (id: string) => { const r = readItem(`.cache/e2e/items/${id}`); expect(r.problems).toEqual([]); return r.item as any; };
const errors: string[] = [];
/** Each starts with the item as it came. */
test.beforeEach(({ page }) => { fs.rmSync('.cache/e2e/items/ct-subdural', { recursive: true, force: true }); fs.cpSync('items/ct-subdural', '.cache/e2e/items/ct-subdural', { recursive: true }); errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => expect(errors).toEqual([]));
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const open = async (page: Page, id: string) => { await page.goto(`/#${id}`); await expect(page.locator('.stage__marks')).toBeVisible(); await page.evaluate(() => document.fonts.ready.then(() => null)); };
type Q = [number, number];
const px = async (page: Page, [x, y]: Q) => { const r = (await page.locator('.stage__marks').boundingBox())!; return [r.x + x * r.width, r.y + y * r.height] as const; };
const click = async (page: Page, q: Q) => page.mouse.click(...await px(page, q));
const drag = async (page: Page, a: Q, b: Q, steps = 4) => { await page.mouse.move(...await px(page, a)); await page.mouse.down(); await page.mouse.move(...await px(page, b), { steps }); await page.mouse.up(); };
const tool = async (page: Page, name: string) => page.getByRole('group', { name: 'Tools' }).getByRole('button', { name, exact: true }).click(), near = (page: Page, name: string) => page.locator('.details').getByRole('button', { name, exact: true });
const tool0 = (page: Page, name: string) => page.locator('.tools').getByRole('button', { name });
const row = (page: Page, name: RegExp) => page.locator('.row__main').filter({ hasText: name }), what = (page: Page) => page.locator('.details__what'), label = (page: Page) => page.getByRole('textbox', { name: 'Label' });
/** The lines in a group or a combined shape. */
const under = (page: Page, name: RegExp) => page.locator('.tree__list > li').filter({ has: page.locator(':scope > .row .row__name', { hasText: name }) }).locator('.tree__list .row__name');
const carry = async (page: Page, from: RegExp, to: RegExp, part: number, dx = 70) => { const a = (await row(page, from).first().boundingBox())!, b = (await row(page, to).first().boundingBox())!, y = b.y + b.height * part; await page.mouse.move(a.x + 60, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + dx, y - 8, { steps: 3 }); await page.mouse.move(b.x + dx, y); };
const draw = async (page: Page, t: string, a: Q, b: Q, name = '') => { await tool(page, t); await drag(page, a, b); if (name) await label(page).fill(name); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
/** The outline a shape's drawn with. */
const edge = (page: Page, id: string) => page.locator(`.stage__marks g[data-id="${id}"] path`).first().getAttribute('d');

test('simple shapes made into one: chosen together, joined, cut out, overlapped, changed, and taken apart', async ({ page }) => {
  await open(page, 'ct-subdural'); await draw(page, 'Box', [0.05, 0.03], [0.25, 0.1], 'Airway'); await draw(page, 'Box', [0.2, 0.05], [0.3, 0.12]);
  // A box dragged round them chooses both; there's one bar, with what can be made of them.
  await drag(page, [0.02, 0.01], [0.35, 0.14]); await expect(what(page)).toHaveText('2 chosen'); await wcag(page); await near(page, 'Join').click(); await expect(row(page, /Airway/)).toHaveAttribute('aria-pressed', 'true'); await expect(under(page, /Airway/)).toHaveText(['Box', 'Box']); await expect(page.locator('.stage__marks .badge')).toHaveCount(5);
  // Drawn as one line round both, with the parts under it only while it's chosen.
  const [box] = await page.locator('.stage__marks g.chosen').evaluateAll((l) => l.map((e) => e.getAttribute('data-id')!)), joined = await edge(page, box!); await expect(page.locator('[data-part]')).toHaveCount(2); await page.keyboard.press('Escape'); await expect(page.locator('[data-part]')).toHaveCount(0);
  // Clicked once it's all of it; again, the part there.
  await click(page, [0.27, 0.05]); await expect(row(page, /Airway/)).toHaveAttribute('aria-pressed', 'true'); await click(page, [0.27, 0.05]); await expect(under(page, /Airway/).last()).toBeVisible(); await expect(page.locator('.row--on .row__name')).toHaveText('Box'); await expect(page.getByRole('textbox', { name: 'Name' })).toBeVisible(); await expect(near(page, 'Join')).toHaveAttribute('aria-pressed', 'true');
  await near(page, 'Cut out').click(); await expect(page.locator('.row--on .row__name')).toHaveText('Cut-out'); const cut = await edge(page, box!); expect(cut).not.toBe(joined); await near(page, 'Overlap').click(); await expect(page.locator('.row--on .row__name')).toHaveText('Overlap'); expect(await edge(page, box!)).not.toBe(cut); await near(page, 'Cut out').click(); await wcag(page);
  // The part alone moves; Escape goes back out to the whole; the whole moves with its parts.
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Shift+ArrowLeft'); expect(await edge(page, box!)).not.toBe(cut); await page.keyboard.press('Escape'); await expect(row(page, /Airway/)).toHaveAttribute('aria-pressed', 'true'); const parts = () => page.locator('[data-part] path').evaluateAll((l) => l.map((e) => e.getAttribute('d'))), was = await parts(); await drag(page, [0.08, 0.03], [0.08, 0.06]); (await parts()).forEach((d, i) => expect(d).not.toBe(was[i]));
  await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible(); const kept = find(disk('ct-subdural').marks, box) as any; expect(kept).toMatchObject({ label: 'Airway', combined: true }); expect(kept.children.map((c: any) => [c.shape, c.op])).toEqual([['box', undefined], ['box', 'cut']]);
  await near(page, 'Separate').click(); await expect(under(page, /Airway/)).toHaveText(['Box', 'Box']); await expect(page.locator('.stage__marks [data-part]')).toHaveCount(0);
});
test('in the list: one shape dropped on another joins it; dragged further left, a part comes out; and what can’t be part of one goes beside it', async ({ page }) => {
  await open(page, 'ct-subdural'); await draw(page, 'Box', [0.7, 0.03], [0.8, 0.1], 'Consolidation'); await draw(page, 'Box', [0.75, 0.05], [0.9, 0.12], 'test area'); await draw(page, 'Line', [0.6, 0.9], [0.8, 0.9], 'Tube');
  await carry(page, /test area/, /Consolidation/, 0.5); await expect(page.locator('.row--in')).toContainText('Consolidation'); await expect(page.locator('.tree__held')).toHaveText('test area joins Consolidation'); await page.mouse.up(); await expect(under(page, /Consolidation/)).toHaveText(['Box', 'test area']);
  await carry(page, /Tube/, /Consolidation/, 0.5); await expect(page.locator('.row--in')).toHaveCount(0); await page.mouse.up(); await expect(under(page, /Consolidation/)).toHaveText(['Box', 'test area']);
  // Under the last part: straight down stays in, further left is out, and the whole's a plain box again.
  await carry(page, /^Box$/, /test area/, 0.9); await page.mouse.up(); await expect(under(page, /Consolidation/)).toHaveText(['test area', 'Box']); await carry(page, /test area/, /^Box$/, 0.9, -8); await page.mouse.up(); await expect(under(page, /Consolidation/)).toHaveCount(0); await expect(row(page, /test area/)).toHaveCount(1); await expect(row(page, /Consolidation/)).toHaveCount(1); await expect(page.locator('.stage__marks [data-part]')).toHaveCount(0);
});
test('a piece cut out of an area: any shape drawn over it, then Cut out; it’s then a part, chosen, moved and deleted by itself', async ({ page }) => {
  await open(page, 'ct-subdural'); await expect(page.locator('.tools').getByRole('button', { name: 'Cut out' })).toHaveCount(0); await expect(page.getByText('Place without dragging')).toHaveCount(0);
  await tool(page, 'Area'); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await label(page).fill('With a gap'); const hole = row(page, /^Cut-out/), id = (await page.locator('.stage__marks g.chosen').getAttribute('data-id'))!, whole = await edge(page, id), ops = page.getByRole('group', { name: 'Combine with With a gap' });
  const ring = async (at: Q, r: number) => { await page.mouse.move(...await px(page, [at[0] + r, at[1]])); await page.mouse.down(); for (let i = 1; i < 25; i++) await page.mouse.move(...await px(page, [at[0] + r * Math.cos(i / 4), at[1] + r * 0.8 * Math.sin(i / 4)])); await page.mouse.up(); };
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await tool(page, 'Area'); await ring([0.5, 0.52], 0.05); await ops.getByRole('button', { name: 'Cut out' }).click(); await expect(hole).toHaveAttribute('aria-pressed', 'true'); await expect(row(page, /With a gap/)).toHaveAttribute('aria-pressed', 'false'); const gap = await edge(page, id); expect(gap).not.toBe(whole); expect(gap!.match(/M/g)!.length).toBe(2);
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Shift+ArrowRight'); expect(await edge(page, id)).not.toBe(gap); await page.getByRole('button', { name: 'Delete cut-out' }).click(); await expect(hole).toHaveCount(0); await expect(row(page, /With a gap/)).toHaveCount(1); expect(await edge(page, id)).toBe(whole);
  // An oval does as well, and a second goes in the same shape. Off everything, there's nothing to combine with.
  for (const n of [1, 2]) { await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await tool(page, 'Oval'); await drag(page, [0.42 + n * 0.05, 0.48], [0.45 + n * 0.05, 0.52]); await ops.getByRole('button', { name: 'Cut out' }).click(); } await expect(hole).toHaveText(['Cut-out 1', 'Cut-out 2']);
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await tool(page, 'Box'); await drag(page, [0.92, 0.03], [0.98, 0.1]); await expect(near(page, 'Cut out')).toHaveCount(0); await wcag(page);
});
test('straight lines from corner to corner, then a corner made smooth and bent by its handles, and the wobble taken out', async ({ page }) => {
  await open(page, 'ct-subdural'); await tool(page, 'Area'); const at: Q[] = [[0.06, 0.05], [0.2, 0.05], [0.2, 0.15], [0.06, 0.15]]; for (const q of at) { await click(page, q); await page.waitForTimeout(30); } await expect(page.getByRole('status')).toContainText('Click the first again'); await click(page, at[0]!);
  await expect(what(page)).toHaveText('Area'); const id = (await page.locator('.stage__marks g.chosen').getAttribute('data-id'))!; expect((await edge(page, id))!).not.toContain('C');
  // A point, a corner; smooth, it has handles; one's dragged, and the other stays in line.
  await near(page, 'Points').click(); await click(page, at[2]!); const bar = page.getByRole('group', { name: 'This point' }); await expect(bar.getByRole('button', { name: 'Corner' })).toHaveAttribute('aria-pressed', 'true'); const sharp = await edge(page, id); await bar.getByRole('button', { name: 'Smooth' }).click(); expect(await edge(page, id)).not.toBe(sharp);
  const handle = page.locator('.stage__marks .grip rect'); await expect(handle).toHaveCount(2); await wcag(page); const h = (await handle.last().boundingBox())!, smooth = await edge(page, id); await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down(); await page.mouse.move(h.x + 5, h.y + 45, { steps: 4 }); await page.mouse.up(); expect(await edge(page, id)).not.toBe(smooth); await expect(what(page)).toHaveText('Area');
  await bar.getByRole('button', { name: 'Corner' }).click(); await expect(handle).toHaveCount(0);
  await page.keyboard.press('Escape'); await row(page, /^Area$/).click(); const edges = page.getByRole('group', { name: 'Edge' }); await edges.getByRole('button', { name: 'Curved' }).click(); const round = await edge(page, id); await page.getByRole('button', { name: 'Smooth out' }).click(); expect(await edge(page, id)).not.toBe(round); await edges.getByRole('button', { name: 'Straight' }).click();
  // A line, ended by a double-click; and one given up on.
  await tool(page, 'Line'); await click(page, [0.7, 0.9]); await page.waitForTimeout(400); await click(page, [0.8, 0.95]); await page.waitForTimeout(400); await page.mouse.dblclick(...await px(page, [0.9, 0.9])); await expect(what(page)).toHaveText('Line');
  await tool(page, 'Line'); await click(page, [0.7, 0.8]); await click(page, [0.8, 0.8]); await page.keyboard.press('Escape'); await expect(row(page, /^Line/)).toHaveCount(1);
  await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible(); expect((all(disk('ct-subdural').marks).find((n) => n.id === id) as any).points.length).toBe(4);
});
test('redacted: any shape, in a colour picked from the picture and shown first; painted out of the file itself, and undo can’t bring it back', async ({ page }) => {
  const dir = '.cache/e2e/items/ct-subdural', before = disk('ct-subdural'), sum = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex'), file = () => fs.readFileSync(`${dir}/${disk('ct-subdural').media.file}`), was = sum(file());
  await open(page, 'ct-subdural'); await expect(tool0(page, 'Redact')).toHaveCount(0); await tool(page, 'Oval'); await drag(page, [0.4, 0.4], [0.6, 0.5]); const cover = page.locator('.stage__marks > path'), fill = () => cover.getAttribute('fill'), go = page.getByRole('button', { name: 'Redact for good' });
  await near(page, 'Redact…').click(); await expect(page.locator('.details')).toContainText('can’t be undone. The original is still on radiopaedia.org.'); await wcag(page); const round = await fill(); expect(round).toMatch(/^#[0-9a-f]{6}$/);
  // The preview follows the pointer: black off the head, bright on the skull. A click keeps it.
  await page.mouse.move(...await px(page, [0.05, 0.05])); await expect.poll(fill).toBe('#000000'); await page.mouse.move(...await px(page, [0.52, 0.145])); await expect.poll(fill).toMatch(/^#[ef]/); await page.mouse.move(5, 300); await expect.poll(fill).toBe(round); await click(page, [0.05, 0.05]); await page.mouse.move(5, 300); await expect.poll(fill).toBe('#000000');
  // Given up on, nothing's changed, and the shape's still there.
  await page.keyboard.press('Escape'); await expect(go).toHaveCount(0); expect(sum(file())).toBe(was); await expect(what(page)).toHaveText('Oval'); await near(page, 'Redact…').click(); await near(page, 'White').click(); expect(await fill()).toBe('#ffffff');
  await go.click(); await expect(page.getByRole('status')).toContainText('Redacted'); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible({ timeout: 5000 }); const now = disk('ct-subdural'); expect(sum(file())).not.toBe(was); expect(now.media.sha256).toBe(sum(file())); expect(now.checked).toBeNull(); expect(now.marks).toEqual(before.marks); expect([now.media.width, now.media.height]).toEqual([before.media.width, before.media.height]);
  // Nothing in its folder is the picture as it was.
  for (const f of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) if (f.isFile()) expect(sum(fs.readFileSync(`${f.parentPath}/${f.name}`))).not.toBe(was);
  const at = (x: number, y: number) => page.evaluate(async ([x, y]) => { const src = document.querySelector('.stage__base image')!.getAttribute('href')!, b = await createImageBitmap(await (await fetch(src!)).blob()), c = new OffscreenCanvas(b.width, b.height).getContext('2d')!; c.drawImage(b, 0, 0); return [...c.getImageData(x! * b.width, y! * b.height, 1, 1).data].slice(0, 3); }, [x, y]);
  for (const [x, y] of [[0.42, 0.45], [0.5, 0.45], [0.5, 0.41]] as Q[]) for (const v of await at(x, y)) expect(v).toBeGreaterThan(245); for (const v of await at(0.41, 0.41)) expect(v, 'an oval, not the box round it').toBeLessThan(200);
  // Undo brings back the shape, and only that.
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(row(page, /^Oval/)).toHaveCount(1); for (const v of await at(0.5, 0.45)) expect(v).toBeGreaterThan(245); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible({ timeout: 5000 }); expect(sum(file())).not.toBe(was);
  await page.reload(); await expect(page.locator('.stage__marks')).toBeVisible(); for (const v of await at(0.5, 0.45)) expect(v).toBeGreaterThan(245);
});
