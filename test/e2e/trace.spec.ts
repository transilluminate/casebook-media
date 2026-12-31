import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { APP } from '../ports.ts';
import { readItem } from '../../format/store.ts';
import { labelsOf } from '../../format/tree.ts';
import { calm } from './calm.ts';

const disk = (id: string) => { const r = readItem(`.cache/e2e/items/${id}`); expect(r.problems).toEqual([]); return labelsOf(r.item!) as any[]; };
const box = async (page: Page, a: [number, number], b: [number, number]) => { const r = (await page.locator('.stage__marks').boundingBox())!, at = ([x, y]: [number, number]) => [r.x + x * r.width, r.y + y * r.height] as const; await page.mouse.move(...at(a)); await page.mouse.down(); await page.mouse.move(...at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...at(b)); await page.mouse.up(); };
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const label = (page: Page) => page.getByRole('textbox', { name: 'Label' }), line = (page: Page) => page.locator('.stage__marks .chosen path').first().getAttribute('d');

test('nothing is downloaded until it is asked for', async ({ page }) => {
  const asked: string[] = []; await page.route('**/__trace/{light,full}', (r) => { asked.push(r.request().method()); return r.fulfill({ json: { ready: false, getting: asked.includes('POST'), got: 31e6, total: 62e6, error: '' } }); });
  await page.goto('/#ct-subdural'); await page.getByRole('button', { name: 'Trace', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Needs a one-off download'); expect(asked).toEqual(['GET']); await wcag(page);
  await page.getByRole('button', { name: 'Download (62 MB)' }).click(); await expect(page.getByRole('status')).toHaveText('Downloading: 31 of 62 MB'); await expect(page.getByRole('progressbar', { name: 'Downloading' })).toBeVisible(); await wcag(page);
});
test('an ECG has no tracing tool', async ({ page }) => { await page.goto('/#ecg-af-fast'); await expect(page.getByRole('button', { name: 'Box', exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Trace', exact: true })).toHaveCount(0); });

test.describe('with the model here', () => {
  test.skip(!fs.existsSync('.cache/models/vision_encoder_quantized.onnx_data'), 'download the lighter model once to run these');
  test.beforeEach(() => test.setTimeout(90000));
  const ready = async (page: Page, id: string) => { await page.goto(`/#${id}`); await page.getByRole('button', { name: 'Trace', exact: true }).click(); await expect(page.getByRole('status')).toContainText('Drag a box round it.', { timeout: 60000 }); };
  test('a box on a CT becomes an outline of what is in it, there and then; another can be tried; and undone, there’s nothing', async ({ page }) => {
    const away: string[] = []; page.on('request', (r) => { if (!r.url().startsWith(APP) && !/^(blob|data):/.test(r.url())) away.push(r.url()); });
    await ready(page, 'ct-subdural'); await box(page, [0.54, 0.32], [0.66, 0.52]); await expect(page.locator('.stage__working .spinner')).toBeVisible(); await wcag(page); await expect(label(page)).toBeVisible({ timeout: 60000 }); await expect(page.locator('.stage__working')).toHaveCount(0); await expect(page.locator('.details__what')).toHaveText('Area'); await wcag(page);
    const first = await line(page), more = page.getByRole('button', { name: 'Try another outline' }); if (await more.count()) { await more.click(); expect(await line(page)).not.toBe(first); }
    await page.keyboard.press('ControlOrMeta+z'); while (await page.getByRole('button', { name: 'Undo', exact: true }).isEnabled()) await page.keyboard.press('ControlOrMeta+z'); await expect(label(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Trace', exact: true }).click(); await box(page, [0.54, 0.32], [0.66, 0.52]); await expect(label(page)).toBeVisible({ timeout: 60000 });
    await page.getByRole('textbox', { name: 'Label' }).fill('Traced ventricle'); await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('status')).toHaveText('Saved.');
    const s = disk('ct-subdural').find((m: any) => m.label === 'Traced ventricle').shapes[0], xs = s.points.map((p: number[]) => p[0]), ys = s.points.map((p: number[]) => p[1]);
    expect(s.shape).toBe('area'); expect(Math.min(...xs)).toBeGreaterThan(0.52); expect(Math.max(...xs)).toBeLessThan(0.68); expect(Math.min(...ys)).toBeGreaterThan(0.3); expect(Math.max(...ys)).toBeLessThan(0.54); expect(away).toEqual([]);
  });
  test('on a clip it is followed through the frames, and moving on before it’s done calls it off', async ({ page }) => {
    await ready(page, 'aaa'); await page.getByLabel('Frame', { exact: true }).fill('36'); await box(page, [0.42, 0.21], [0.56, 0.46]);
    await page.getByRole('button', { name: 'Next frame' }).click(); await page.waitForTimeout(3000); await expect(label(page)).toHaveCount(0); await page.getByRole('button', { name: 'Previous frame' }).click();
    await box(page, [0.42, 0.21], [0.56, 0.46]); await expect(label(page)).toBeVisible({ timeout: 60000 }); await expect(page.locator('.timeline__key')).toHaveCount(1); await page.getByRole('textbox', { name: 'Label' }).fill('Traced blood');
    await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('status')).toHaveText('Saved.', { timeout: 30000 }); expect(Object.keys(disk('aaa').find((m: any) => m.label === 'Traced blood').shapes[0].keys)).toEqual(['36']);
  });
  test('without dragging: a box is placed, then swapped for what is in it', async ({ page }) => {
    await ready(page, 'ct-subdural'); await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('status')).toContainText('then press Enter');
    for (const [edge, key, times] of [['Left edge', 'ArrowRight', 9], ['Bottom edge', 'ArrowUp', 7], ['Top edge', 'ArrowUp', 3]] as const) { await page.locator('.stage__sheet').focus(); while ((await page.getByRole('status').textContent()) !== `${edge}.`) await page.keyboard.press(']'); for (let i = 0; i < times; i++) await page.keyboard.press(`Shift+${key}`); }
    await page.locator('.stage__sheet').focus(); await page.keyboard.press('Enter');
    const what = page.locator('.details__what'); await expect(what).toHaveText('Area', { timeout: 60000 }); await page.keyboard.press('ControlOrMeta+z'); await expect(what).toHaveText('Box');
  });
});
