import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { calm } from './calm.ts';

// The demo, as built: only files, in a folder of somebody's site.
const HERE = 'http://127.0.0.1:4791/casebook-media/', wrong: string[] = [];
test.beforeEach(({ page }) => {
  wrong.length = 0; page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(HERE) && !/^(data|blob):/.test(r.url())) wrong.push(`asked for ${r.url()}`); });
});
test.afterEach(() => expect(wrong).toEqual([]));

test('every item opens, with nothing asked of anywhere else', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(HERE); await expect(page.getByText('This is a demo')).toBeVisible(); await expect(page.locator('.cards > li').first()).toBeVisible(); const all = await page.locator('.cards > li > a').evaluateAll((as) => as.map((a) => a.getAttribute('href')!)); expect(all.length).toBeGreaterThan(5);
  await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0); await expect(page.getByRole('button', { name: /^Delete / })).toHaveCount(0);
  await calm(page); expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  for (const a of all) { await page.goto(HERE + a); await expect(page.getByRole('button', { name: 'Copy the marks' }), a).toBeVisible(); await expect(page.getByRole('heading', { name: /^About this/ }), a).toBeVisible();
    // Not a mark that goes by one of those names, as the one on the aorta does.
    await expect(page.getByRole('button', { name: /^(Trace|Anatomy|Redact|Put in Casebook)/ }).and(page.locator(':not(.row__main)')), a).toHaveCount(0); await page.screenshot({ path: `test-results/demo-${a.slice(1)}.png` }); }
});
test('what’s changed is still there after a reload', async ({ page }) => {
  await page.goto(`${HERE}#xray-hand`);
  await page.getByLabel('Title').fill('A hand of my own'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText('Saved in this browser.')).toBeVisible();
  await page.goto(HERE); await page.reload(); await expect(page.locator('.cards > li').filter({ hasText: 'A hand of my own' })).toHaveCount(1);
});
