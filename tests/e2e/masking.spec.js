import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('Encrypted checkbox masks the value immediately; eye toggle reveals it', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('MaskTest');
  const row = page.locator('.field-row').first(); // default "Login" text field
  const valueInput = row.locator('input.field-value-input');
  await valueInput.fill('alice@example.com');
  await expect(valueInput).toHaveAttribute('type', 'text');

  // Checking Encrypted masks the value right away and shows the eye toggle.
  await row.locator('.field-enc-toggle input[type=checkbox]').check();
  await expect(valueInput).toHaveAttribute('type', 'password');
  await expect(row.locator('.toggle-vis')).toBeVisible();

  // The eye reveals it for editing, and masks again on second click.
  await row.locator('.toggle-vis').click();
  await expect(valueInput).toHaveAttribute('type', 'text');
  await row.locator('.toggle-vis').click();
  await expect(valueInput).toHaveAttribute('type', 'password');

  // Save requires every field to have a value - fill the default Password too.
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('masked-pass');

  // The masked state is data-driven: it survives save → reopen.
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
  await page.locator('.entry-card', { hasText: 'MaskTest' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  await page.locator('#view-edit-btn').click();
  const reopened = page.locator('.field-row').first().locator('input.field-value-input');
  await expect(reopened).toHaveAttribute('type', 'password');
});

test('BIP-39 words are masked by default; one eye toggles all of them', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'BIP-39' }).click();

  const words = page.locator('.bip39-word-input');
  await expect(words.first()).toHaveAttribute('type', 'password'); // masked by default

  const eye = page.locator('.bip39-eye');
  await eye.click();
  await expect(words.first()).toHaveAttribute('type', 'text');
  await eye.click();
  await expect(words.first()).toHaveAttribute('type', 'password');
});

test('Multi-line: Encrypted blurs the value; eye toggle removes the blur', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('MLTest');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Multi-line' }).click();

  const row = page.locator('.field-row').last();
  const ta = row.locator('textarea.field-value-input');
  await ta.fill('some secret note');

  // Not encrypted by default → no blur, eye hidden.
  await expect(ta).not.toHaveClass(/field-masked-blur/);
  await expect(row.locator('.toggle-vis')).toBeHidden();

  // Checking Encrypted blurs the value and shows the eye.
  await row.locator('.field-enc-toggle input[type=checkbox]').check();
  await expect(ta).toHaveClass(/field-masked-blur/);
  await expect(row.locator('.toggle-vis')).toBeVisible();

  // The eye removes the blur, and re-applies it on the second click.
  await row.locator('.toggle-vis').click();
  await expect(ta).not.toHaveClass(/field-masked-blur/);
  await row.locator('.toggle-vis').click();
  await expect(ta).toHaveClass(/field-masked-blur/);
});

test('Date: Encrypted blurs the value immediately; eye toggle removes the blur', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('DateTest');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Date' }).click();

  const row = page.locator('.field-row').last();
  const dateInput = row.locator('input[type=date]');
  await dateInput.fill('2026-01-15');

  // Not encrypted by default → no blur, eye hidden.
  await expect(dateInput).not.toHaveClass(/field-masked-blur/);
  await expect(row.locator('.toggle-vis')).toBeHidden();

  // Checking Encrypted blurs the value right away and shows the eye toggle.
  await row.locator('.field-enc-toggle input[type=checkbox]').check();
  await expect(dateInput).toHaveClass(/field-masked-blur/);
  await expect(row.locator('.toggle-vis')).toBeVisible();

  // The eye reveals it for editing, and re-applies the blur on the second click.
  await row.locator('.toggle-vis').click();
  await expect(dateInput).not.toHaveClass(/field-masked-blur/);
  await row.locator('.toggle-vis').click();
  await expect(dateInput).toHaveClass(/field-masked-blur/);
});

test('Table: Encrypted masks all cells; eye in the head toggles them', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('TblTest');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Table' }).click();

  const row = page.locator('.field-row').last();
  const cells = row.locator('.tbl-cell-input');
  await cells.first().fill('cell value');

  // Not encrypted by default → cells are plain text, eye hidden.
  await expect(cells.first()).toHaveAttribute('type', 'text');
  await expect(row.locator('.field-eye-btn')).toBeHidden();

  // Checking Encrypted masks every cell and shows the eye (in the head, near remove).
  await row.locator('.field-enc-toggle input[type=checkbox]').check();
  await expect(cells.first()).toHaveAttribute('type', 'password');
  await expect(row.locator('.field-eye-btn')).toBeVisible();

  // The eye reveals the cells, and masks them again on the second click.
  await row.locator('.field-eye-btn').click();
  await expect(cells.first()).toHaveAttribute('type', 'text');
  await row.locator('.field-eye-btn').click();
  await expect(cells.first()).toHaveAttribute('type', 'password');
});
