import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('length limits: over-limit name/label/value show inline error and mark Save incomplete', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  const nameInput = page.locator('#entry-name');
  await nameInput.fill('LimitTest');

  // Default rows: Login (text) + Password - both capped at 512 chars.
  const row0 = page.locator('.field-row').first();
  const row1 = page.locator('.field-row').nth(1);
  await row0.locator('.field-value-input').fill('a'.repeat(10));
  await row1.locator('.field-value-input').fill('b'.repeat(10));
  const saveBtn = page.locator('[data-action="entry-save"]');
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);

  // Value over the 512 cap → inline error under that field + Save disabled.
  await row0.locator('.field-value-input').fill('a'.repeat(600));
  const err0 = row0.locator('.field-length-error');
  await expect(err0).toBeVisible();
  await expect(err0).toContainText('Max 512 characters');
  await expect(saveBtn).toHaveClass(/is-incomplete/);

  // Back under the cap (exactly at it) → error clears, Save re-enabled.
  await row0.locator('.field-value-input').fill('a'.repeat(512));
  await expect(err0).toBeHidden();
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);

  // Field label over its 50-char cap → inline error + Save disabled.
  const label = row1.locator('.field-label-input');
  await label.fill('x'.repeat(60));
  const err1 = row1.locator('.field-length-error');
  await expect(err1).toBeVisible();
  await expect(err1).toContainText('max 50 characters');
  await expect(saveBtn).toHaveClass(/is-incomplete/);
  await label.fill('Password'); // restore a sane label (also clears the error)
  await expect(err1).toBeHidden();

  // Entry name over its 255-char cap → inline error under the name + Save disabled.
  await nameInput.fill('n'.repeat(300));
  const nameErr = page.locator('#entry-name-error');
  await expect(nameErr).toBeVisible();
  await expect(nameErr).toContainText('Max 255 characters');
  await expect(saveBtn).toHaveClass(/is-incomplete/);
  await nameInput.fill('LimitTest');
  await expect(nameErr).toBeHidden();
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);
});
