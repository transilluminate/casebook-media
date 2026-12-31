import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readItem } from '../../format/store.ts';
import { labelsOf } from '../../format/tree.ts';
import { calm } from './calm.ts';

const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const panel = (page: Page) => page.locator('.editor__layers .panel'), rows = (page: Page) => page.locator('.row__main'), /** Those someone has added, by name. */ mine = (page: Page) => page.locator('.row:has(.row__n) .row__name'), tool = (page: Page) => page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: 'Anatomy', exact: true }), status = (page: Page) => page.getByRole('status');
const open = async (page: Page, id: string) => { await page.goto(`/#${id}`); await tool(page).click(); };
const point = async (page: Page, x: number, y: number) => { const r = (await page.locator('.stage__marks').boundingBox())!; await page.mouse.move(r.x + x * r.width, r.y + y * r.height); };
const add = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^Add ${name} \\d\\d%$`) });

test('it asks before downloading, and is only for pictures', async ({ page }) => {
  const asked: string[] = []; await page.route('**/__trace/xray', (r) => { asked.push(r.request().method()); return r.fulfill({ json: { ready: false, getting: false, got: 0, total: 203e6, error: '' } }); });
  await open(page, 'xray-hand'); await expect(status(page)).toContainText('Plain X-rays only'); await expect(page.getByRole('button', { name: 'Download (203 MB)' })).toBeVisible(); expect(asked).toEqual(['GET']); await wcag(page);
  await page.goto('/#aaa'); await expect(page.locator('.stage__marks')).toBeVisible(); await expect(tool(page)).toHaveCount(0);
});
test.describe('with the model here', () => {
  test.skip(!fs.existsSync('.cache/models/flexray-flux0375-256-fp16.onnx'), 'download the X-ray model once to run these');
  test.beforeEach(() => test.setTimeout(90000));
  test('a chest: click it on the picture or in the list, and it turns solid where it is', async ({ page }) => {
    await open(page, 'xray-chest'); await expect(page.getByLabel('Body part')).toHaveValue('chest', { timeout: 60000 }); const names = () => page.locator('.row__name').evaluateAll((l) => l.map((e) => e.textContent!.replace('Add ', ''))), first = await names(); expect(first.slice(0, 5)).toEqual(['Organs', 'Lungs', 'Heart', 'Liver', 'Spleen']);
    // The heart, over a lung: its name, how sure, what else is there, and which line it is.
    await point(page, 0.62, 0.7); await expect(page.locator('.tag strong')).toHaveText('Heart'); await expect(page.locator('.tag')).toContainText(/\d\d%/); await expect(page.locator('.heat')).toHaveCount(1); await expect(page.locator('.row--hot')).toContainText('Heart');
    for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); await wcag(page); }
    const r = (await page.locator('.stage__marks').boundingBox())!, y = async (name: string) => (await rows(page).filter({ hasText: name }).boundingBox())!.y, was = await y('Heart'); await page.mouse.click(r.x + 0.62 * r.width, r.y + 0.7 * r.height); await expect(mine(page)).toHaveText(['Heart']); await expect(add(page, 'Heart')).toHaveCount(0); await expect(tool(page)).toHaveAttribute('aria-pressed', 'true'); expect(await y('Heart')).toBe(was);
    // By keyboard, which stays on the line it was on.
    await add(page, 'Lungs').focus(); await page.keyboard.press('Enter'); await expect(mine(page)).toHaveText(['Lungs', 'Heart']); await expect(rows(page).filter({ hasText: 'Lungs' })).toBeFocused(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await expect(add(page, 'Liver')).toBeFocused(); expect(await names()).toEqual(first);
    await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(add(page, 'Lungs')).toBeVisible(); await page.getByRole('button', { name: 'Redo' }).click(); await expect(add(page, 'Lungs')).toHaveCount(0);
    // Clicked again, it's chosen; deleted, it's faint again, in the same place.
    await page.mouse.click(r.x + 0.62 * r.width, r.y + 0.49 * r.height); await rows(page).filter({ hasText: 'Heart' }).click(); await page.getByRole('button', { name: 'Delete Heart' }).click(); await expect(add(page, 'Heart')).toBeVisible(); expect(await names()).toEqual(first); await add(page, 'Heart').click();
    await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible(); const kept = readItem('.cache/e2e/items/xray-chest'), [lungs, heart] = labelsOf(kept.item!) as any[]; expect(kept.problems).toEqual([]); expect(kept.item!.checked).toBeNull(); expect(heart.shapes[0].by).toMatchObject({ model: 'FleXray', part: 'heart' }); expect(kept.item!.marks.map((m) => m.id)).toEqual(['organs']);
    // Each lung on its own side, and the heart between them and lower than their tops.
    const mid = (s: any, k: number) => s.points.reduce((t: number, p: number[]) => t + p[k]!, 0) / s.points.length, xs = lungs.shapes.map((s: any) => mid(s, 0)).sort(); expect(xs[0]).toBeLessThan(0.4); expect(xs[1]).toBeGreaterThan(0.6); expect(mid(heart.shapes[0], 0)).toBeGreaterThan(xs[0]); expect(mid(heart.shapes[0], 0)).toBeLessThan(xs[1]); expect(mid(heart.shapes[0], 1)).toBeGreaterThan(0.5);
  });
  test('ribs: folded away till wanted, in order, added all at once, or to a group chosen first', async ({ page }) => {
    await open(page, 'xray-chest'); await expect(page.getByLabel('Body part')).toHaveValue('chest', { timeout: 60000 }); const had = await mine(page).count(), sure = async () => (await page.locator('.row--found .row__more').allTextContents()).filter((t) => t.endsWith('%')).map(parseFloat);
    // Only what's unfolded can be pointed at. (The heart is there by now.)
    await point(page, 0.3, 0.92); await expect(page.locator('.tag strong')).toHaveText('Liver'); const lines = page.locator('.stage__marks > g[pointer-events=none]'), few = await lines.count(); await page.getByRole('button', { name: 'Unfold: Ribs' }).click(); expect(await lines.count()).toBeGreaterThan(few + 11); await point(page, 0.62, 0.7); await expect(page.locator('.tag strong')).toHaveText(/ribs$/); await page.getByRole('button', { name: 'Unfold: Vertebrae' }).click(); const names = (await page.locator('.row--found .row__name').allTextContents()).map((n) => n.replace('Add ', ''));
    expect(names.filter((n) => / rib/.test(n)).map((n) => parseInt(n))).toEqual(Array.from({ length: 12 }, (_, i) => i + 1)); expect(names.filter((n) => / vertebra/.test(n)).slice(0, 5).map((n) => n.split(' ')[0])).toEqual(['C6', 'C7', 'T1', 'T2', 'T3']); await page.getByRole('button', { name: 'Fold: Vertebrae' }).click();
    expect(Math.min(...await sure())).toBeLessThan(80); await page.getByLabel('Confidence').fill('85'); expect(Math.min(...await sure())).toBeGreaterThanOrEqual(85);
    const all = page.getByRole('button', { name: /^Add all \d+: Ribs/ }), n = Number(/\d+/.exec((await all.getAttribute('aria-label'))!)![0]); expect(n).toBeGreaterThan(6); await all.click(); await expect(mine(page)).toHaveCount(had + n); await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(mine(page)).toHaveCount(had);
    // Somewhere to put them first, then the ribs to put there, from the picture and from the list.
    await page.getByRole('button', { name: 'New group' }).click(); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Broken ribs'); await expect(page.locator('.say')).toContainText('Adding to Broken ribs'); const r = (await page.locator('.stage__marks').boundingBox())!; await point(page, 0.3, 0.45); const rib = await page.locator('.tag strong').textContent(); await page.mouse.click(r.x + 0.3 * r.width, r.y + 0.45 * r.height); await add(page, '9th ribs').click();
    const mineNow = page.locator('.tree__list > li').filter({ has: page.locator('.row__name', { hasText: 'Broken ribs' }) }).locator('.tree__list .row__name'); await expect(mineNow).toHaveText([rib!, '9th ribs']); await expect(add(page, '9th ribs')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible(); expect((readItem('.cache/e2e/items/xray-chest').item!.marks.at(-1) as any).children.map((c: any) => c.label)).toEqual([rib, '9th ribs']);
  });
  test('a crop loses nothing that was found, and a graphics chip that gives up part way is done without', async ({ page }) => {
    // The first look fails, as Safari's has: the page starts afresh, and says nothing of it.
    await page.addInitScript(() => { const Real = Worker; let failed = false; (window as any).workers = 0; (window as any).Worker = class extends Real { constructor(u: string | URL, o?: WorkerOptions) { super(u, o); (window as any).workers++; }
      override postMessage(m: any, t?: any) { if (m.ask?.kind !== 'name' || failed) return super.postMessage(m, t); failed = true; setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { id: m.id, error: 'failed to call OrtRun(). ERROR_CODE: 1, Failed to download data from buffer. wgpu::MapAsyncStatus value: 3' } }))); } }; });
    const said: string[] = []; await page.exposeFunction('heard', (t: string) => said.push(t)); await open(page, 'xray-hip'); await page.evaluate(() => new MutationObserver(() => (window as any).heard(document.querySelector('[role=status]')!.textContent)).observe(document.querySelector('[role=status]')!, { childList: true, characterData: true, subtree: true }));
    await expect(page.getByLabel('Body part')).toHaveValue('pelvis', { timeout: 60000 }); expect(await page.evaluate(() => (window as any).workers)).toBe(2); expect(said.join(' ')).not.toMatch(/Ort|wgpu|undefined/);
    const found = page.locator('.row--found .row__name'), had = await found.allTextContents(), spots = () => page.locator('.stage__marks > g[pointer-events=none]').count(); expect(had.length).toBeGreaterThan(2); expect(await spots()).toBeGreaterThan(2);
    // Cropped to its top half, all of it is still there, and still where it was on the picture.
    const whole = (await page.locator('.stage__marks').getAttribute('viewBox'))!.split(' ').map(Number); await page.getByRole('button', { name: 'Crop', exact: true }).click(); await page.getByRole('button', { name: 'Whole picture' }).click(); const r = (await page.locator('.stage__marks').boundingBox())!; await page.mouse.move(r.x + r.width / 2, r.y + r.height - 1); await page.mouse.down(); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.8); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.6); await page.mouse.up(); await page.getByRole('button', { name: 'Done' }).click();
    for (const n of had) await expect(found.filter({ hasText: n })).toHaveCount(1); await tool(page).click(); await page.waitForTimeout(4000); const now = await found.allTextContents(); for (const n of had) expect(now).toContain(n); await expect(status(page)).not.toContainText(/Ort|didn’t/);
    await add(page, had.find((n) => /Femur/.test(n))!.replace('Add ', '')).click(); await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible(); const femur = labelsOf(readItem('.cache/e2e/items/xray-hip').item!).find((m) => /Femur/.test(m.label)) as any; expect(femur.shapes[0].points.every((p: number[]) => p[0]! >= 0 && p[1]! <= 1)).toBe(true); expect(whole.length).toBe(4);
    // Something found can be dragged to a group of someone's own too. Put back after, for the tests that follow.
    await page.getByRole('button', { name: 'New group' }).click(); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Look here'); const a = (await page.locator('.row--found .row__main').filter({ hasText: /%/ }).first().boundingBox())!, name = (await page.locator('.row--found .row__main').filter({ hasText: /%/ }).first().locator('.row__name').textContent())!.replace('Add ', ''), b = (await rows(page).filter({ hasText: 'Look here' }).boundingBox())!; await page.mouse.move(a.x + 50, a.y + 12); await page.mouse.down(); await page.mouse.move(b.x + 50, b.y + 5); await page.mouse.move(b.x + 50, b.y + b.height / 2); await page.mouse.up();
    await expect(page.locator('.tree__list > li').filter({ has: page.locator('.row__name', { hasText: 'Look here' }) }).locator('.tree__list .row__name').first()).toHaveText(name); while (await page.getByRole('button', { name: 'Undo', exact: true }).isEnabled()) await page.getByRole('button', { name: 'Undo', exact: true }).click(); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  });
  test('what was found is kept: there at once next time, without the model; and what’s dragged out of it can be dragged back', async ({ page }) => {
    // The first look, if nothing before has had one. After it, as if the model had never been downloaded.
    let gone = false; await page.route('**/__trace/xray', (r) => (gone ? r.fulfill({ json: { ready: false, getting: false, got: 0, total: 203e6, error: '' } }) : r.continue())); await open(page, 'xray-chest'); await expect(add(page, 'Liver')).toBeVisible({ timeout: 60000 }); await expect.poll(() => fs.existsSync('.cache/e2e/items/xray-chest/detected.json')).toBe(true); expect(fs.statSync('.cache/e2e/items/xray-chest/detected.json').size).toBeLessThan(400e3); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
    const asked: string[] = []; page.on('request', (r) => { if (/flexray|\.onnx|__trace\/xray/.test(r.url()) && r.method() !== 'HEAD') asked.push(r.url()); }); gone = true; await page.goto('about:blank'); await page.goto('/#xray-chest'); await expect(page.locator('.stage__marks')).toBeVisible(); const t = Date.now(); await tool(page).click(); await expect(add(page, 'Liver')).toBeVisible({ timeout: 2000 }); expect(Date.now() - t).toBeLessThan(2000); await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0); expect(asked.filter((u) => /onnx/.test(u))).toEqual([]);
    // Pointed at, it still shows how sure it is, spot by spot.
    await point(page, 0.3, 0.92); await expect(page.locator('.tag strong')).toHaveText('Liver'); await expect(page.locator('.heat')).toHaveCount(1);
    const line = (name: RegExp) => page.locator('.row').filter({ has: page.locator('.row__name', { hasText: name }) }).first().locator('.row__main'), carry = async (from: RegExp, to: RegExp) => { const a = (await line(from).boundingBox())!, b = (await line(to).boundingBox())!; await page.mouse.move(a.x + 50, a.y + 12); await page.mouse.down(); await page.mouse.move(b.x + 50, b.y + 5, { steps: 3 }); await page.mouse.move(b.x + 50, b.y + b.height / 2); await expect(page.locator('.row--in')).toHaveCount(1); await page.mouse.up(); };
    const inside = (name: string) => page.locator('.tree__list > li').filter({ has: page.locator(':scope > .row .row__name', { hasText: name }) }).locator('.tree__list .row__name'); await page.getByRole('button', { name: 'New group' }).click(); await expect(page.getByRole('textbox', { name: 'Label' })).toBeFocused(); await page.keyboard.type('Mine');
    // Out of Organs, faint or not, to a group of someone's own; then back, though Organs has nothing solid left in it.
    await carry(/Spleen/, /^Mine$/); await expect(inside('Mine')).toHaveText(['Spleen']); await expect(add(page, 'Spleen')).toHaveCount(0); const order = async () => (await inside('Organs').allTextContents()).map((x) => x.replace('Add ', '')); await carry(/^Spleen$/, /^Organs$/); await expect(inside('Mine')).toHaveCount(0); expect(await order()).toEqual(['Lungs', 'Heart', 'Liver', 'Spleen']); await expect(line(/^Spleen$/)).toHaveAttribute('aria-pressed', 'true');
    // And onto one of the faint ones there is as good.
    await carry(/^Spleen$/, /^Mine$/); await carry(/^Spleen$/, /Liver/); expect(await order()).toEqual(['Lungs', 'Heart', 'Liver', 'Spleen']); while (await page.getByRole('button', { name: 'Undo', exact: true }).isEnabled()) await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible({ timeout: 8000 });
  });
  test('it isn’t offered on a CT; nor is it sure of one whose title doesn’t say it is, and it says so', async ({ page }) => {
    await page.goto('/#ct-subdural'); await expect(page.locator('.stage__marks')).toBeVisible(); await expect(tool(page)).toHaveCount(0); await page.getByLabel('Title').fill('One slice of a head');
    await tool(page).click(); await expect(status(page)).toContainText('It only knows plain X-rays', { timeout: 60000
  }); });
  test('Trace knows the names: a thigh bone outlined is offered as one', async ({ page }) => {
    test.skip(!fs.existsSync('.cache/models/vision_encoder_quantized.onnx_data'), 'download the lighter model once to run this');
    await open(page, 'xray-hip'); await expect(page.getByLabel('Body part')).toHaveValue('pelvis', { timeout: 60000 }); await page.getByRole('button', { name: 'Hide what was detected' }).click(); await page.getByRole('button', { name: 'Trace', exact: true }).click(); await expect(status(page)).toContainText('Drag a box round it.', { timeout: 60000 });
    await point(page, 0.06, 0.09); await page.mouse.down(); await point(page, 0.4, 0.5); await point(page, 0.63, 0.99); await page.mouse.up(); await expect(mine(page)).toHaveText(['Femur'], { timeout: 60000 });
    // And the outline can be done again, from itself.
    const line = () => page.locator('.stage__marks .chosen path').first().getAttribute('d'), once = await line(); await page.locator('.row__main', { hasText: 'Femur' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Trace what’s in it' }).click(); await expect.poll(line, { timeout: 60000 }).not.toBe(once); await expect(mine(page)).toHaveText(['Femur']);
    // It's labelled, so it isn't suggested again, even by another name.
    await page.getByRole('textbox', { name: 'Label' }).fill('Thigh bone'); await tool(page).click(); await expect(add(page, 'Hip bone')).toBeVisible(); await expect(add(page, 'Femur')).toHaveCount(0);
  });
  test('a hand: bones that touch come separately, and another body part can be tried', async ({ page }) => {
    await open(page, 'xray-hand'); await expect(page.getByLabel('Body part')).toHaveValue('wrist', { timeout: 60000 }); await add(page, 'Phalanges').click(); expect(Number(await page.locator('.row:has(.row__n) .row__more').textContent())).toBeGreaterThan(8);
    await page.getByLabel('Body part').selectOption('skull'); await expect(panel(page)).toContainText('Nothing found for this body part.');
  });
  // Last, as it saves labels on the film.
  test('a hand: no bone of the palm is cut across, which would pass for a break', async ({ page }) => {
    await open(page, 'xray-hand'); await expect(page.getByLabel('Body part')).toHaveValue('wrist', { timeout: 60000 }); await add(page, 'Metacarpals').click(); await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
    const { shapes } = labelsOf(readItem('.cache/e2e/items/xray-hand').item!).find((m) => m.label === 'Metacarpals') as any, long = shapes.map(({ points: p }: any) => Math.max(...p.flatMap((a: number[]) => p.map((b: number[]) => Math.hypot(a[0]! - b[0]!, ((a[1]! - b[1]!) * 1363) / 960)))));
    // The shortest, the thumb's, is about a quarter of the film's width.
    expect(shapes.length).toBeGreaterThan(2); expect(shapes.length).toBeLessThan(6); expect(Math.min(...long)).toBeGreaterThan(0.2);
  });
});
