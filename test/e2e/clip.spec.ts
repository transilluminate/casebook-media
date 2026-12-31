import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { calm } from './calm.ts';

// The POCUS Atlas isn't asked: its answers are made up here.
const gif = fs.readFileSync('items/aaa/source.gif'), one = (id: string, title: string, author = 'Ann Example, MD', here: string | null = null) => ({ id, title, says: `${title}, seen well.`, author, topic: 'Heart: normal', page: 'https://www.thepocusatlas.com/normal-cardiac-anatomy', here });
const errors: string[] = [], asked: string[] = []; test.afterEach(() => expect(errors).toEqual([]));
test.beforeEach(async ({ page }) => {
  errors.length = asked.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/__clip/**', async (r) => {
    const u = new URL(r.request().url()), all = [one('1-A', 'Normal PLAX'), one('2-B', 'Another view', ''), one('3-C', 'Third view', 'Me', 'aaa')], f = all.filter((c) => c.title.toLowerCase().includes((u.searchParams.get('words') ?? '').toLowerCase())); asked.push(`${r.request().method()} ${u.pathname} ${r.request().postData() ?? ''}`.trim());
    if (u.pathname.includes('/gif/')) return r.fulfill({ contentType: 'image/gif', body: gif }); if (u.pathname.includes('/add/')) return r.fulfill({ json: JSON.parse(fs.readFileSync('items/aaa/item.json', 'utf8')) });
    return r.fulfill({ json: { total: f.length, clips: f, topics: [{ name: 'Heart: normal', count: 3 }] } });
  });
});
const wcag = async (page: Page) => expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
const picture = (page: Page) => page.locator('.ecg-find__clip canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
test('found by words, gone through by the arrow keys, played and paused, and marked up with someone to credit', async ({ page }) => {
  await page.goto('/'); await page.getByRole('link', { name: 'Find a clip' }).click(); await expect(page.getByRole('heading', { name: '3 clips' })).toBeVisible(); await expect(page.locator('.ecg-find__clip canvas')).toBeVisible(); await wcag(page);
  const a = await picture(page); await expect.poll(() => picture(page)).not.toBe(a); await page.getByRole('button', { name: 'Pause' }).click(); const b = await picture(page); await page.waitForTimeout(400); expect(await picture(page)).toBe(b);
  await page.keyboard.press('ArrowDown'); await expect(page.getByRole('heading', { name: 'Another view' })).toBeVisible(); await page.getByRole('button', { name: 'Mark up' }).click(); await expect(page.getByLabel(/Contributor/)).toBeFocused(); await expect(page.locator('.ecg-find__who')).toContainText('Required'); await wcag(page); expect(asked.join()).not.toContain('POST');
  await page.keyboard.press('ArrowDown'); await expect(page.getByRole('heading', { name: 'Another view' })).toBeVisible(); await page.getByLabel(/Contributor/).fill('Bo Person'); await page.getByRole('button', { name: 'Mark up' }).click(); await expect(page.locator('.stage__marks')).toBeVisible(); expect(asked).toContain('POST /__clip/add/2-B {"author":"Bo Person"}');
  await page.goBack(); await expect(page.getByRole('heading', { name: 'Another view' })).toBeVisible(); await page.getByLabel('Words').fill('third'); await expect(page.getByRole('heading', { name: '1 clip' })).toBeVisible(); await page.getByRole('button', { name: 'Open', exact: true }).click(); await expect(page.locator('.stage__marks')).toBeVisible();
});
test('for anyone who’s asked for less movement it waits; and on a phone nothing runs off the side', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 360, height: 740 }); await page.goto('/#clip'); await expect(page.getByRole('button', { name: 'Play' })).toBeVisible(); const a = await picture(page); await page.waitForTimeout(400); expect(await picture(page)).toBe(a); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360); await wcag(page);
});
