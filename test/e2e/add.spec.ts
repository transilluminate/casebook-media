import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readItem } from '../../format/store.ts';
import { calm } from './calm.ts';

test('a picture copied from a page: pasted, credited from its address, kept, and ready to mark up', async ({ page }) => {
  await page.goto('/#add'); await expect(page.getByRole('heading', { name: 'Add a picture' })).toBeVisible();
  expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  const png = fs.readFileSync('items/ct-subdural/image.png').toString('base64');
  await page.evaluate((b64) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, png);
  await expect(page.getByAltText('The picture you added')).toBeVisible();
  await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'https://radiopaedia.org/cases/some-case?lang=gb&utm=x'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await expect(page.getByRole('combobox', { name: 'Source' })).toHaveValue('radiopaedia'); await expect(page.getByLabel('Licence')).toHaveValue('CC BY-NC-SA 3.0');
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.locator('.field__wrong')).toHaveText(['Required', 'Required', 'Required', 'Required', 'Required']); await expect(page.getByLabel(/no patient-identifiable information/)).toBeFocused(); await expect(page.getByLabel('Author')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByLabel('Source URL')).not.toHaveAttribute('aria-invalid');
  for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); expect((await calm(page), await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([]); }
  await page.getByLabel('Author').fill('A Person'); await page.getByLabel('rID').fill('12345'); await page.getByLabel('Title').fill('CT head, one slice'); await page.getByLabel('Interpretation').fill('One slice of a CT head'); await page.getByLabel(/no patient-identifiable information/).check();
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByRole('button', { name: 'Area' })).toBeVisible(); await expect(page.locator('.credit')).toContainText('courtesy of A Person. rID: 12345');
  const r = readItem('.cache/e2e/items/ct-head-one-slice'); expect(r.problems).toEqual([]); expect(r.item!.source.url).toBe('https://radiopaedia.org/cases/some-case'); expect(r.item!.media.file).toBe('image.png');
});
