import { test } from '@playwright/test';
test('look', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = (n: string) => page.screenshot({ path: `out/look/${n}.png` });
  await page.goto('/'); await page.waitForTimeout(900); await shot('library');
  for (const id of ['pvcs-two-shapes', 'ecg-af-fast', 'rhythm-changes', 'ct-subdural', 'aaa']) { await page.goto(`/#${id}`); await page.waitForTimeout(id === 'aaa' ? 1800 : 700); await page.locator('.row__main').first().click(); await page.waitForTimeout(200); await shot(id); }
  await page.setViewportSize({ width: 390, height: 800 });
  for (const id of ['', 'ecg-af-fast', 'aaa']) { await page.goto(`/#${id}`); await page.waitForTimeout(1200); await shot(`phone-${id || 'library'}`); }
  console.log('errors', errors);
});
