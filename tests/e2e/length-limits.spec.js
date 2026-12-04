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

test('folder name counter tracks length and flags over-limit before save', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('[data-action="folder-new"]').click();
  await expect(page.locator('#folder-modal')).toHaveClass(/active/);
  const counter = page.locator('#folder-name-counter');
  const err = page.locator('#folder-name-error');
  await expect(counter).toHaveText('0/64');

  await page.locator('#folder-name-input').fill('Work');
  await expect(counter).toHaveText('4/64');
  await expect(counter).not.toHaveClass(/over/);
  await expect(err).toBeHidden();

  await page.locator('#folder-name-input').fill('x'.repeat(70));
  await expect(counter).toHaveText('70/64');
  await expect(counter).toHaveClass(/over/);
  await expect(err).toBeVisible();
  await expect(err).toContainText('max 64 characters');

  await page.locator('#folder-name-input').fill('Work');
  await expect(err).toBeHidden();
  await expect(counter).not.toHaveClass(/over/);
});

test('entry name and field value counters track length and flag over-limit', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Gmail');
  await expect(page.locator('#entry-name-counter')).toHaveText('5/255');

  const row = page.locator('.field-row').first();
  const counter = row.locator('.field-value-counter');
  await row.locator('.field-value-input').fill('a'.repeat(600));
  await expect(counter).toHaveText('600/512');
  await expect(counter).toHaveClass(/over/);

  await row.locator('.field-value-input').fill('abc');
  await expect(counter).toHaveText('3/512');
  await expect(counter).not.toHaveClass(/over/);
});
