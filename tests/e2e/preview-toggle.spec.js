import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('preview field chips: click toggles on/off; third selection replaces the oldest (FIFO)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // One entry carrying four distinct previewable field labels.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Multi');
  const row0 = page.locator('.field-row').nth(0);
  await row0.locator('input.field-label-input').fill('Alpha');
  await row0.locator('input.field-value-input').fill('alpha-val');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('pass');

  const addText = async (label, value) => {
    await page.locator('[data-action="field-picker-open"]').click();
    await page.locator('#field-picker button', { hasText: /^aa text$/i }).click();
    const row = page.locator('.field-row').last();
    await row.locator('input.field-label-input').fill(label);
    await row.locator('input.field-value-input').fill(value);
  };
  await addText('Beta', 'beta-val');
  await addText('Gamma', 'gamma-val');

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  const chip = (name) => page.locator('#view-settings-chips .view-setting-chip', { hasText: name });
  const headCell = (text) => page.locator('#entries-head .eh-cell', { hasText: text });

  // Initially nothing selected.
  await expect(chip('Alpha')).not.toHaveClass(/active/);

  // Click once → active + column appears in the header.
  await chip('Alpha').click();
  await expect(chip('Alpha')).toHaveClass(/active/);
  await expect(headCell(/^Alpha$/)).toHaveCount(1);
  await expect(page.locator('.preview-cell', { hasText: 'alpha-val' })).toBeVisible();

  // Second selection → both columns.
  await chip('Beta').click();
  await expect(chip('Beta')).toHaveClass(/active/);
  await expect(headCell(/^Alpha$/)).toHaveCount(1);
  await expect(headCell(/^Beta$/)).toHaveCount(1);

  // Third selection → oldest (Alpha) is replaced by FIFO.
  await chip('Gamma').click();
  await expect(chip('Gamma')).toHaveClass(/active/);
  await expect(chip('Alpha')).not.toHaveClass(/active/);
  await expect(headCell(/^Alpha$/)).toHaveCount(0);
  await expect(headCell(/^Beta$/)).toHaveCount(1);
  await expect(headCell(/^Gamma$/)).toHaveCount(1);

  // Clicking an active chip again → toggles it off.
  await chip('Beta').click();
  await expect(chip('Beta')).not.toHaveClass(/active/);
  await expect(headCell(/^Beta$/)).toHaveCount(0);
  await expect(chip('Gamma')).toHaveClass(/active/);
  await expect(headCell(/^Gamma$/)).toHaveCount(1);
});
