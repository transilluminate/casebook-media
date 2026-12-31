import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { APP } from '../ports.ts';
import { readItem } from '../../format/store.ts';
import { all, find, labelsOf } from '../../format/tree.ts';

const disk = (id: string) => { const r = readItem(`.cache/e2e/items/${id}`); expect(r.problems).toEqual([]); return r.item as any; };
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => expect(errors).toEqual([]));
const open = async (page: Page, id: string) => { await page.goto(`/#${id}`); await expect(page.locator('.stage__marks')).toBeVisible(); };
/** From one place on the drawing to another, as fractions of it. */
const drag = async (page: Page, a: [number, number], b: [number, number]) => { const r = (await page.locator('.stage__marks').boundingBox())!, at = ([x, y]: [number, number]) => [r.x + x * r.width, r.y + y * r.height] as const; await page.mouse.move(...at(a)); await page.mouse.down(); await page.mouse.move(...at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...at(b)); await page.mouse.up(); };
const status = (page: Page) => page.getByRole('status');
/** A mark in the tree, by its label or what it is; and what's said of the one chosen. */
const row = (page: Page, name: RegExp) => page.locator('.row__main').filter({ hasText: name }), what = (page: Page) => page.locator('.details__what'), rows = (page: Page) => page.locator('.row__main');
/** Takes hold of one part of what's chosen, as many steps round as it takes. */
const part = async (page: Page, name: string) => { await page.locator('.stage__sheet').focus(); for (let i = 0; i < 40; i++) { await page.keyboard.press(']'); if (((await status(page).textContent()) ?? '').startsWith(name)) return; } throw new Error(`no ${name}`); };
/** One line of the tree to another: onto its middle, or its top or bottom edge. */
const carry = async (page: Page, from: RegExp, to: RegExp, where: 'in' | 'above' | 'below') => { const a = (await row(page, from).first().boundingBox())!, b = (await row(page, to).first().boundingBox())!, y = b.y + b.height * { in: 0.5, above: 0.1, below: 0.9 }[where]; await page.mouse.move(a.x + 60, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 70, y - 8); await page.mouse.move(b.x + 70, y); };

/** How wide the chosen box is, on the screen. */
const wide = async (page: Page) => (await page.locator('.stage__marks .chosen rect').first().boundingBox())!.width;
test('the AF baseline: widen the box, draw another by the same label, undo, redo, save', async ({ page }) => {
  await open(page, 'ecg-af-fast'); await page.getByLabel('Rhythm strip (II)').check(); await expect(rows(page)).toHaveCount(2); await row(page, /No P waves/).click();
  // Ten seconds after a 10 mm lead-in, 25 mm to the second: the box's right edge is at 3.88 s.
  const x = (t: number) => (10 + t * 25) / 260, c = await page.locator('.stage__marks .chosen rect').boundingBox(), r = (await page.locator('.stage__marks').boundingBox())!, y = (c!.y + c!.height / 2 - r.y) / r.height;
  const was = await wide(page); await drag(page, [x(3.88), y], [x(4.6), y]); expect((await wide(page)) - was).toBeCloseTo((r.width * 0.72 * 25) / 260, -1);
  await page.getByRole('button', { name: 'Box', exact: true }).click(); await expect(page.locator('.say')).toContainText('Adding to No P waves');
  // It's now a group of two, under the one label.
  await drag(page, [x(6), y - 0.06], [x(6.6), y + 0.06]); await expect(rows(page)).toHaveText([/Irregularly/, /2No P waves/, /^Box, II, 3\.58/, /^Box, II, 6\.0/]); await expect(page.locator('.stage__marks .badge')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+z'); await expect(rows(page)).toHaveCount(2); await page.keyboard.press('ControlOrMeta+Shift+z'); await expect(rows(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.');
  const m = labelsOf(disk('ecg-af-fast'))[1]! as any; expect(m.id).toBe('no-p-waves'); expect(m.shapes.length).toBe(2); expect(m.shapes[0].to).toBeCloseTo(4.6, 1); await page.reload(); await expect(rows(page)).toHaveCount(4);
});
test('a box on its own is a box: no number, and nothing to fill in before it’s kept; a label gives it one', async ({ page }) => {
  await open(page, 'rhythm-changes'); await page.keyboard.press('b'); await drag(page, [0.1, 0.2], [0.4, 0.8]); await expect(rows(page)).toHaveText([/Ventricular fibrillation/, /^Box, /]); await expect(page.locator('.stage__marks .badge')).toHaveCount(1); await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible({ timeout: 4000 }); expect(disk('rhythm-changes').marks[1]).toMatchObject({ id: 'box', shape: 'box' });
  await page.keyboard.press('Escape'); await expect(page.getByText('One shape has no label')).toBeVisible(); await rows(page).last().click();
  // Enter names it, and Enter again goes back to it.
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Sinus rhythm'); await page.keyboard.press('Enter'); await expect(page.locator('.stage__sheet')).toBeFocused(); await expect(rows(page)).toHaveText([/^1Ventricular/, /^2Sinus rhythm/]); await expect(page.locator('.stage__marks .badge')).toHaveCount(2);
  // Its look: a colour of its own, its outline and a fill.
  await page.getByRole('radio', { name: 'Purple' }).check(); await page.getByRole('button', { name: 'Dotted' }).click(); await page.getByRole('button', { name: 'Tinted' }).click(); await expect(page.locator('.stage__marks [data-id=box] rect')).toHaveAttribute('stroke', '#7a35a0'); await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.'); expect(disk('rhythm-changes').marks[1]).toMatchObject({ label: 'Sinus rhythm', colour: 'purple', line: 'dotted', fill: true });
});
test('a box and its size, and which group it’s in, without dragging anything', async ({ page }) => {
  await open(page, 'pvcs-two-shapes'); await row(page, /second shape/).focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Box', exact: true }).focus(); await page.keyboard.press('Enter'); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); const under = (id: string) => page.locator('.tree__list .tree__list').nth(id === 'first' ? 0 : 1).locator('.row');
  await expect(under('second')).toHaveCount(3); const was = await wide(page);
  await part(page, 'Right edge'); await page.keyboard.press('ArrowRight'); expect(await wide(page)).toBeGreaterThan(was); await page.keyboard.press('['); await page.keyboard.press('['); await expect(status(page)).toHaveText('All of it.');
  await page.locator('.stage__sheet').focus(); await page.keyboard.press('Delete'); await expect(under('second')).toHaveCount(2);
  // With the arrow keys alone: down to a box, and it's chosen.
  await row(page, /second shape/).focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.getByLabel('Group', { exact: true }).selectOption({ label: 'PVC, first shape' }); await expect(under('first')).toHaveCount(7); await expect(under('second')).toHaveCount(1); await page.getByLabel('Group', { exact: true }).selectOption({ label: 'None' }); await expect(under('first')).toHaveCount(6); await expect(rows(page).last()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Move up the list' }).click(); await expect(rows(page).last()).not.toHaveAttribute('aria-pressed', 'true');
});
test('several at once: chosen with Shift, moved together, grouped, named, and ungrouped', async ({ page }) => {
  await open(page, 'ct-subdural'); await page.getByRole('button', { name: 'Box', exact: true }).click(); await drag(page, [0.6, 0.6], [0.7, 0.7]); await page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: 'Box', exact: true }).click(); await drag(page, [0.3, 0.75], [0.4, 0.8]); await page.keyboard.press('Escape');
  const r = (await page.locator('.stage__marks').boundingBox())!, at = async (id: string) => (await page.locator(`.stage__marks [data-id=${id}] path`).first().boundingBox())!, edge = [r.x + r.width * 0.65, r.y + r.height * 0.6] as const, n = await rows(page).count();
  await page.mouse.click(...edge); await expect(what(page)).toHaveText('Box'); await page.keyboard.down('Shift'); await page.mouse.click(r.x + r.width * 0.35, r.y + r.height * 0.75); await page.keyboard.up('Shift'); await expect(what(page)).toHaveText('2 chosen'); const [a, b] = [await at('box'), await at('box-2')];
  await page.mouse.move(...edge); await page.mouse.down(); await page.mouse.move(edge[0] + 20, edge[1]); await page.mouse.move(edge[0] + 30, edge[1]); await page.mouse.up(); expect((await at('box')).x - a.x).toBeCloseTo(30, 0); expect((await at('box-2')).x - b.x).toBeCloseTo(30, 0);
  await page.keyboard.press('ControlOrMeta+g'); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Artefact'); await expect(rows(page)).toHaveCount(n + 1); await expect(page.locator('.stage__marks [data-id^=box] .badge')).toHaveText(['5', '5']);
  // Folded away, it still shows which group the one chosen is in.
  await page.getByRole('button', { name: 'Fold: Artefact' }).click(); await expect(rows(page)).toHaveCount(n - 1); await page.mouse.click(edge[0] + 30, edge[1]); await expect(page.locator('.row--holds')).toContainText('Artefact'); await row(page, /Artefact/).click(); await page.getByRole('button', { name: 'Ungroup' }).click(); await expect(rows(page)).toHaveCount(n); await expect(what(page)).toHaveText('2 chosen'); await page.getByRole('button', { name: 'Delete these' }).click(); await expect(rows(page)).toHaveCount(n - 2);
});
test('a clip: fix an outline on one frame, and it is followed through the rest and saved', async ({ page }) => {
  await open(page, 'aaa'); await row(page, /Flowing blood/).click();
  await page.getByLabel('Frame', { exact: true }).fill('20'); const n = await page.locator('.timeline__key').count();
  const g = (await page.locator('.stage__marks .grip').first().boundingBox())!; await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + g.width / 2 + 30, g.y + g.height / 2 + 5); await page.mouse.move(g.x + g.width / 2 + 40, g.y + g.height / 2 + 5); await page.mouse.up();
  await expect(page.locator('.timeline__key')).toHaveCount(n + 1); await expect(status(page)).toHaveText('', { timeout: 15000 });
  await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.', { timeout: 15000 });
  expect(Object.keys((find(disk('aaa').marks, 'channel') as any).keys)).toContain('20');
});
test('one beat of many: drag it, take it away, and have them found again', async ({ page }) => {
  await open(page, 'ecg-af-fast'); await page.getByLabel('Rhythm strip (II)').check(); const beat = page.locator('.stage__marks [data-id="irregular"] circle').nth(4), beats = page.locator('.stage__marks [data-id="irregular"] circle[fill=transparent]');
  const at = async () => { const b = (await beat.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; }, was = await at();
  // Straight onto a beat, with nothing chosen first.
  await page.mouse.move(...was); await page.mouse.down(); await page.mouse.move(was[0] + 12, was[1]); await page.mouse.move(was[0] + 20, was[1]); await page.mouse.up(); expect((await at())[0] - was[0]).toBeGreaterThan(14);
  await expect(beats).toHaveCount(18); await page.keyboard.press('Delete'); await expect(beats).toHaveCount(17); await page.getByRole('button', { name: 'Find the beats again' }).click(); await expect(beats).toHaveCount(18); expect(Math.abs((await at())[0] - was[0])).toBeLessThan(1);
  await page.mouse.click(...was); await page.getByRole('button', { name: 'Remove this beat' }).click(); await expect(beats).toHaveCount(17);
  // Two clicks to choose it, or on its number, never add a beat.
  await page.keyboard.press('Escape'); const n = (await page.locator('[data-id="irregular"] .badge').boundingBox())!; await page.mouse.dblclick(n.x + n.width / 2, n.y + n.height / 2); await expect(beats).toHaveCount(17); await page.mouse.dblclick(n.x + n.width / 2, n.y + n.height / 2); await expect(beats).toHaveCount(17);
  await page.getByLabel('Show the time between beats').uncheck(); await expect(page.locator('.stage__marks [data-id="irregular"] text')).toHaveCount(1);
});
test('beat detection: they show before anything is chosen, a click takes a lead, and its box is dragged shorter', async ({ page }) => {
  await open(page, 'ecg-af-fast'); await page.getByRole('button', { name: 'Beat detection' }).click(); const ghosts = page.locator('.stage__marks > g[pointer-events=none]'); await expect(ghosts.locator('path').nth(60)).toBeAttached(); await expect(ghosts.locator('rect')).toHaveCount(0);
  // V4's part of the 12-lead, top right.
  const r = (await page.locator('.stage__marks').boundingBox())!, x = (t: number) => r.x + (r.width * (10 + t * 25)) / 260, y = r.y + r.height * 0.12; await page.mouse.move(x(8.6), y); await expect(ghosts.locator('rect')).toHaveCount(1); await page.mouse.click(x(8.6), y);
  await expect(what(page)).toHaveText('Beats'); await expect(rows(page).last()).toHaveText('5 beats, V4, 7.50 to 10.00 s'); await expect(ghosts).toHaveCount(0); const box = (await page.locator('[data-zone][data-id="beats"] rect').boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + 40, box.y + box.height / 2); await page.mouse.move(x(8.5), box.y + box.height / 2); await page.mouse.up(); await expect(rows(page).last()).toHaveText(/^3 beats, V4, 8\.[45]\d to 10\.00 s$/);
  // There's room in the box to draw another shape.
  await page.getByRole('button', { name: 'Box', exact: true }).click(); await drag(page, [0.9, 0.1], [0.93, 0.17]); await expect(rows(page).last()).toHaveText(/^Box, V4/);
});
test('a clip: what a shape does as it plays is chosen beside it, and the next one does the same', async ({ page }) => {
  await open(page, 'aaa'); await page.getByRole('button', { name: 'Pause' }).click(); await row(page, /Spine/).click(); const moves = page.getByLabel('As the clip plays'); await expect(moves).toHaveValue('still');
  const top = () => page.locator('.stage__marks [data-id="spine"] path').first().getAttribute('d'); await page.getByLabel('Frame', { exact: true }).fill('20'); const was = await top(); await moves.selectOption('Follows and bends'); await expect.poll(top, { timeout: 15000 }).not.toBe(was); await moves.selectOption('Where I put it');
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Area', exact: true }).click(); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await expect(moves).toHaveValue('still');
  // A box moves too, in its own way: what outlines do has no bearing on it.
  await page.getByRole('button', { name: 'Box', exact: true }).click(); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await expect(what(page)).toHaveText('Box'); await expect(moves).toHaveValue('still'); await moves.selectOption('Stays still'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Oval', exact: true }).click(); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await expect(moves).toHaveValue('stay');
});
test('the picture never shifts, whatever the tool and whatever’s chosen: marks on the left of it, settings on the right', async ({ page }) => {
  await open(page, 'aaa'); await page.getByRole('button', { name: 'Pause' }).click(); const at = async () => JSON.stringify(await page.locator('.stage__marks').boundingBox()), first = await at();
  for (const t of ['Area', 'Line', 'Box', 'Oval', 'Point', 'Select']) { await page.getByRole('button', { name: t, exact: true }).click(); expect(await at(), t).toBe(first); }
  const r = JSON.parse(first), all = page.viewportSize()!; expect((r.width * r.height) / (all.width * all.height)).toBeGreaterThan(0.4);
  const f = (await page.locator('.stage-frame').boundingBox())!, left = (await page.locator('.tree').boundingBox())!; expect(left.x + left.width).toBeLessThanOrEqual(f.x);
  for (const name of [/Spine/, /Clot inside/, /Flowing blood/]) { await row(page, name).click(); expect(await at()).toBe(first); expect((await page.locator('.details').boundingBox())!.x).toBeGreaterThanOrEqual(f.x + f.width); } await expect(page.locator('.stage-frame .float')).toHaveCount(0);
});
test('closer in, round the pointer; moved about by dragging; and back again', async ({ page }) => {
  await open(page, 'ct-subdural'); const sheet = page.locator('.stage__marks'), was = (await sheet.boundingBox())!, x = was.x + was.width * 0.7, y = was.y + was.height * 0.4, size = page.getByRole('button', { name: /^View, / });
  // Till it's bigger than the window it stays in the middle; from there on, what's under the pointer stays under it.
  const wheel = async (n: number) => { await page.keyboard.down('Control'); for (let i = 0; i < n; i++) await page.mouse.wheel(0, -25); await page.keyboard.up('Control'); }, under = async () => { const r = (await sheet.boundingBox())!; return [(x - r.x) / r.width, (y - r.y) / r.height] as const; };
  await page.mouse.move(x, y); await wheel(4); await expect(size).toHaveText('272%'); const a = await under(); await wheel(2); await expect(size).toHaveText('448%'); const b = await under(); expect(b[0]).toBeCloseTo(a[0], 2); expect(b[1]).toBeCloseTo(a[1], 2); const near = (await sheet.boundingBox())!;
  // On nothing in particular.
  await page.mouse.move(was.x + was.width * 0.6, was.y + was.height * 0.75); await page.mouse.down(); await page.mouse.move(was.x + was.width * 0.6 - 60, was.y + was.height * 0.75 - 40, { steps: 4 }); await page.mouse.up(); const moved = (await sheet.boundingBox())!; expect(moved.x - near.x).toBeCloseTo(-60, 0); expect(moved.y - near.y).toBeCloseTo(-40, 0);
  await size.click(); await page.getByRole('button', { name: 'Smaller' }).click(); await expect(size).toHaveText('338%'); await page.getByRole('button', { name: 'Fit' }).click(); await page.keyboard.press('Escape'); await expect(size).toHaveText('100%'); expect((await sheet.boundingBox())!.width).toBeCloseTo(was.width, 0); await page.keyboard.press('+'); await expect(size).toHaveText('150%');
  // And smaller than the window, in the middle of it.
  await page.keyboard.press('0'); await page.keyboard.press('-'); await page.keyboard.press('-'); await expect(size).toHaveText('44%'); const small = (await sheet.boundingBox())!, f = (await page.locator('.stage-frame').boundingBox())!; expect(small.width / was.width).toBeCloseTo(0.44, 1); expect(small.x + small.width / 2).toBeCloseTo(f.x + f.width / 2, 0); await page.keyboard.press('+'); await page.keyboard.press('+'); await expect(size).toHaveText('100%');
});
test('with nothing chosen, the panel is about the picture', async ({ page }) => {
  await open(page, 'ct-subdural'); const title = page.getByLabel('Title', { exact: true }); await expect(title).toBeVisible(); await expect(page.locator('.credit')).toContainText('CC BY-NC-SA 3.0'); await title.fill('Another title'); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Another title');
  await row(page, /Midline shift/).click(); await expect(title).toHaveCount(0); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Escape'); await expect(title).toBeVisible(); await page.getByRole('button', { name: 'Undo', exact: true }).click();
});
test('the picture’s real edge shows, all the way round', async ({ page }) => {
  await open(page, 'ct-subdural'); const s = (await page.locator('.stage__sheet').boundingBox())!, f = (await page.locator('.stage-frame').boundingBox())!; expect(s.x - f.x).toBeGreaterThan(8); expect(s.y - f.y).toBeGreaterThan(8); expect(f.x + f.width - s.x - s.width).toBeGreaterThan(8); expect(f.y + f.height - s.y - s.height).toBeGreaterThan(8); expect(s.width / s.height).toBeCloseTo(386 / 486, 2);
  const [desk, sheet] = await page.evaluate(() => ['.stage-frame', '.stage__sheet'].map((q) => getComputedStyle(document.querySelector(q)!).backgroundColor)); expect(desk).not.toBe(sheet);
});
test('a point is added and taken away with buttons', async ({ page }) => {
  await open(page, 'ct-subdural'); await row(page, /The left lateral ventricle/).click(); const n = () => page.locator('.stage__marks .grip').count(); await page.getByRole('button', { name: 'Points', exact: true }).click(); const was = await n(); expect(was).toBeGreaterThan(3);
  await part(page, 'Point 2.'); await page.getByRole('button', { name: 'Add a point' }).click(); expect(await n()).toBe(was + 1); await page.getByRole('button', { name: 'Remove this point' }).click(); expect(await n()).toBe(was);
});
test('the tree is put in order by dragging: into a group, between others, and out again', async ({ page }) => {
  await open(page, 'ct-subdural'); const teach = /Findings to teach/, bleed = /Subdural haematoma/, shift = /Midline shift/, falx = /^The line of the falx/, ventricle = /left lateral ventricle/, under = page.locator('.tree__list > li').filter({ has: page.locator('.row__name', { hasText: 'Findings to teach' }) }).locator('.tree__list .row__name'), top = page.locator('.tree > .tree__list > li > .row .row__name'), marks = '.row--in, .row--above, .row--below, .row--end';
  await page.getByRole('button', { name: 'New group' }).click(); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Findings to teach');
  // Escape leaves it where it was; let go, it goes, and it's what's chosen.
  await carry(page, ventricle, teach, 'in'); await expect(page.locator('.row--in')).toContainText('Findings to teach'); await expect(page.locator('.tree__held')).toHaveText(/left lateral ventricle/); await page.keyboard.press('Escape'); await page.mouse.up(); await expect(under).toHaveCount(0); await expect(page.locator(`.tree__held, ${marks}`)).toHaveCount(0);
  await carry(page, ventricle, teach, 'in'); await page.mouse.up(); await expect(under).toHaveText([ventricle]); await expect(row(page, ventricle)).toHaveAttribute('aria-pressed', 'true');
  // The group goes above the first, and the numbers follow. Then two at once, to before the one that's in it.
  await carry(page, teach, bleed, 'above'); await expect(page.locator('.row--above')).toContainText('Subdural'); await page.mouse.up(); await expect(top.first()).toHaveText('Findings to teach'); await expect(row(page, ventricle).locator('.row__n')).toHaveText('1');
  await row(page, bleed).click(); await row(page, shift).click({ modifiers: ['Shift'] }); await carry(page, shift, ventricle, 'above'); await expect(page.locator('.tree__held')).toHaveText('2 marks'); await page.mouse.up(); await expect(under).toHaveText([bleed, shift, ventricle]);
  // Never into itself.
  await carry(page, teach, shift, 'below'); await expect(page.locator(marks)).toHaveCount(0); await page.mouse.up(); await expect(under).toHaveCount(3);
  // Out, to the end of everything.
  const last = (await rows(page).last().boundingBox())!, from = (await row(page, ventricle).boundingBox())!; await page.mouse.move(from.x + 50, from.y + 12); await page.mouse.down(); await page.mouse.move(last.x + 50, last.y + 20); await page.mouse.move(last.x + 50, last.y + last.height + 20); await expect(page.locator('.row--end')).toHaveCount(1); await page.mouse.up(); await expect(under).toHaveText([bleed, shift]); await expect(top.last()).toHaveText(ventricle); await expect(row(page, falx)).toHaveCount(1);
  // A plain click still chooses, straight after.
  await row(page, bleed).click(); await expect(row(page, bleed)).toHaveAttribute('aria-pressed', 'true'); await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.'); expect(disk('ct-subdural').marks[0].children.map((x: any) => x.id)).toEqual(['bleed', 'shift']);
});
test('an image: draw round something, by hand, and it is an area', async ({ page }) => {
  await open(page, 'ct-subdural'); await page.getByRole('button', { name: 'Area' }).click();
  const r = (await page.locator('.stage__marks').boundingBox())!; const at = (i: number) => [r.x + r.width * (0.55 + 0.05 * Math.cos(i / 4)), r.y + r.height * (0.65 + 0.07 * Math.sin(i / 4))] as const;
  await page.mouse.move(...at(0)); await page.mouse.down(); for (let i = 1; i < 25; i++) await page.mouse.move(...at(i)); await page.mouse.up();
  await page.keyboard.press('Enter'); await page.keyboard.type('The other ventricle'); await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.');
  expect(all(disk('ct-subdural').marks).find((x) => x.label === 'The other ventricle')).toMatchObject({ shape: 'area', smooth: true });
});
test('work is kept as you go, and what can’t be yet is still there after a look elsewhere', async ({ page }) => {
  await open(page, 'pvcs-two-shapes'); const n = () => disk('pvcs-two-shapes').marks[0].children.length, was = n(), first = row(page, /^Box/).first(); await first.click(); await page.getByRole('button', { name: 'Delete this' }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible({ timeout: 4000 }); expect(n()).toBe(was - 1); await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect.poll(n, { timeout: 4000 }).toBe(was);
  // Straight out of the door.
  await first.click(); await page.getByRole('button', { name: 'Delete this' }).click(); await page.getByRole('link', { name: 'Library', exact: true }).click(); await expect.poll(n).toBe(was - 1); await expect(page.getByText('unsaved changes')).toHaveCount(0);
  // A title is the one thing it can't do without.
  await page.getByRole('link', { name: /A rhythm strip, two leads/ }).click(); const title = page.getByLabel('Title', { exact: true }), had = await title.inputValue(); await title.fill(''); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(status(page)).toHaveText(/^Not saved: title/); await page.getByRole('link', { name: 'Library', exact: true }).click(); await expect(page.getByText('unsaved changes')).toBeVisible();
  await page.goBack(); await expect(title).toHaveValue(''); await title.fill(had);
});
test('with a finger: scrolling still scrolls, and a tool still draws', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }), page = await c.newPage(); await open(page, 'ecg-af-fast');
  const cdp = await c.newCDPSession(page), swipe = async (a: [number, number], b: [number, number]) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1] }] }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a[0] + ((b[0] - a[0]) * i) / 8, y: a[1] + ((b[1] - a[1]) * i) / 8 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300); };
  const had = await rows(page).count(), left = () => page.locator('.stage').evaluate((e) => e.scrollLeft), y = async () => { const r = (await page.locator('.stage').boundingBox())!; return r.y + r.height * 0.88; };
  await swipe([300, await y()], [120, await y()]); expect(await left()).toBeGreaterThan(50); expect(await page.locator('.row--on').count()).toBe(0);
  await page.getByRole('button', { name: 'Box', exact: true }).tap(); const was = await left(); await swipe([100, (await y()) - 20], [220, (await y()) + 20]);
  expect(await left()).toBe(was); await expect(rows(page)).toHaveCount(had + 1); await c.close();
});
test('it can be used by everyone: nothing found by axe, in light and dark, on every page', async ({ page }) => {
  test.setTimeout(120000);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    for (const id of ['', 'ecg-af-fast', 'pvcs-two-shapes', 'ct-subdural', 'aaa']) {
      await page.goto(`/#${id}`); await page.waitForTimeout(700); const look = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze(), first = (await look()).violations; if (id) { await rows(page).nth(1).click(); if (id === 'aaa') await page.getByRole('button', { name: 'View' }).click(); }
      const r = { violations: [...first, ...(id ? (await look()).violations : [])] };
      expect(r.violations.map((v) => `${scheme} ${id || 'library'} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    }
  }
});
test('a crop: the black border is found, an edge is moved, and only what’s shown changes', async ({ page }) => {
  await open(page, 'xray-hip'); const file = fs.readFileSync('.cache/e2e/items/xray-hip/image.jpg'), view = () => page.locator('.stage__marks').getAttribute('viewBox'), whole = await view();
  await page.getByRole('button', { name: 'Crop', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Crop' })).toBeVisible(); const r = (await page.locator('.stage__marks').boundingBox())!;
  await page.getByRole('button', { name: 'Whole picture' }).click(); await page.mouse.move(r.x + r.width / 2, r.y + r.height - 1); await page.mouse.down(); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.8); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.75); await page.mouse.up();
  // And without dragging.
  await part(page, 'Left edge'); await page.keyboard.press('ArrowRight'); await page.getByRole('button', { name: 'Done' }).click();
  const [x, y, w, h] = (await view())!.split(' ').map(Number) as [number, number, number, number], [, , W, H] = whole!.split(' ').map(Number) as [number, number, number, number]; expect(x).toBeGreaterThan(0); expect(y).toBe(0); expect(x + w).toBeCloseTo(W, 0); expect(h / H).toBeCloseTo(0.75, 1);
  // A mark made on the crop is kept as a place on the whole picture.
  await page.getByRole('button', { name: 'Box', exact: true }).click(); await drag(page, [0.4, 0.5], [0.6, 1]); await page.getByRole('textbox', { name: 'Label' }).fill('Low down'); await page.getByRole('button', { name: 'Save' }).click(); await expect(status(page)).toHaveText('Saved.');
  const kept = disk('xray-hip'); expect(kept.view.crop[3]).toBeCloseTo(0.75, 1); expect(kept.marks[0].to[1]).toBeCloseTo(kept.view.crop[3], 2); expect(fs.readFileSync('.cache/e2e/items/xray-hip/image.jpg').equals(file)).toBe(true);
  await page.getByRole('button', { name: 'Crop', exact: true }).click(); await page.getByRole('button', { name: 'Whole picture' }).click(); await page.getByRole('button', { name: 'Done' }).click(); expect(await view()).toBe(whole); await page.getByRole('button', { name: 'Undo', exact: true }).click(); expect(await view()).not.toBe(whole);
});
test('nothing but its own page may change an item', async ({ request }) => {
  const item = JSON.parse(fs.readFileSync('.cache/e2e/items/ecg-af-fast/item.json', 'utf8')), put = (headers: Record<string, string>, data: unknown = { item, paths: null }, id = 'ecg-af-fast') => request.put(`/__items/${id}`, { headers: { 'content-type': 'application/json', ...headers }, data: JSON.stringify(data) }).then((r) => r.status());
  const good = { origin: APP, 'x-casebook-media': '1' };
  expect(await put({ ...good, origin: 'https://example.com' })).toBe(403); expect(await put({ origin: good.origin })).toBe(403); expect(await put(good, undefined, 'not-here')).toBe(404);
  expect(await put(good, { item: { ...item, marks: [{ id: 'm', shape: 'box', lead: 'II', from: 2, to: 1 }] }, paths: null })).toBe(400);
  expect(await put(good, { item: { ...item, licence: 'CC0 1.0' }, paths: null })).toBe(200); expect(disk('ecg-af-fast').licence).toBe('CC BY 4.0');
});
