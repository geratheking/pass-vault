import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test('basic search filters the entry list', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await addEntry(page, 'Alpha');
  await addEntry(page, 'Beta');
  await expect(page.locator('.entry-card')).toHaveCount(2);

  await page.locator('#search-input').fill('alph');
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('Alpha');

  await page.locator('#search-input').fill('');
  await expect(page.locator('.entry-card')).toHaveCount(2);
});

test('new tags appear in the tag block after entry creation (and drop when the last carrier is deleted)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // Create an entry carrying a brand-new tag.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Tagged');
  // Save requires every field to have a value - fill Login + default Password.
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('user@example.com');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('tagged-pass');
  const tagInput = page.locator('#tags-input');
  await tagInput.fill('work');
  await tagInput.press('Enter');
  await expect(page.locator('#entry-modal #tags-container .tag', { hasText: 'work' })).toBeVisible();
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // The tag block must show the new chip immediately - no other interaction in between.
  const chip = page.locator('#tags-filter-chips .tag-chip', { hasText: 'work' });
  await expect(chip).toBeVisible();

  // Mirror case: deleting the only entry carrying the tag drops the chip again.
  await page.locator('.entry-card', { hasText: 'Tagged' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  await page.locator('#view-delete-btn').click();

  // Master-password confirm modal (prod build) requires password + secret (v2 vault).
  await expect(page.locator('#mp-modal')).toHaveClass(/active/);
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();

  await expect(page.locator('.entry-card', { hasText: 'Tagged' })).toHaveCount(0);
  await expect(chip).toHaveCount(0);
});

test('deleting an entry via the view sidebar removes it', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'ToDelete');

  await page.locator('.entry-card', { hasText: 'ToDelete' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  await page.locator('#view-delete-btn').click();

  // Master-password confirm modal (prod build) requires password + secret (v2 vault).
  await expect(page.locator('#mp-modal')).toHaveClass(/active/);
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();

  await expect(page.locator('#entries-list')).not.toContainText('ToDelete');
});
