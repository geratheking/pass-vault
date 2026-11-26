import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, saveVault, addEntry, writeReopenFile } from './helpers.js';

test('create → add entry → save → reopen → decrypt shows the entry', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');

  const { password, secret } = await createVault(page);
  await addEntry(page, 'GitHub');
  await expect(page.locator('#entries-list')).toContainText('GitHub');

  const savedHtml = await saveVault(page);
  expect(savedHtml).toContain('vault-encrypted-data');
  const reopenPath = writeReopenFile(savedHtml, 'reopen-roundtrip.html');

  const page2 = await context.newPage();
  await page2.goto(reopenPath);
  // Vault present → login required, secret field shown (v2 vault).
  await expect(page2.locator('#secret-key-group')).toBeVisible();
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();

  await expect(page2.locator('#app-screen')).toBeVisible();
  await expect(page2.locator('#entries-list')).toContainText('GitHub');
});

test('date+time field round-trips through save → reopen (canonical ISO datetime)', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // Add an entry with a date field + time.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('DateEntry');
  // Save requires every field to have a value - fill the default Login + Password.
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('date-login');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('date-pass');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Date' }).click();
  const wrap = page.locator('.date-field-wrap').last();
  await wrap.locator('input[type=date]').fill('2026-10-01');
  await wrap.locator('.field-time-check input[type=checkbox]').check();
  // Out-of-range times are rejected and reverted to the last valid value (on commit/blur).
  const timeInput = wrap.locator('.field-time-input');
  await timeInput.fill('98:67');
  await timeInput.press('Tab');
  await expect(timeInput).toHaveValue('');
  await timeInput.fill('14:30');
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  const savedHtml = await saveVault(page);
  const reopenPath = writeReopenFile(savedHtml, 'reopen-datetime.html');

  const page2 = await context.newPage();
  await page2.goto(reopenPath);
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#app-screen')).toBeVisible();

  // View shows both the date and the time.
  await page2.locator('.entry-card', { hasText: 'DateEntry' }).click();
  await expect(page2.locator('#view-modal')).toHaveClass(/active/);
  await expect(page2.locator('#view-body')).toContainText('01/10/2026');
  await expect(page2.locator('#view-body')).toContainText('14:30');

  // Edit modal parses the canonical value back into date + time inputs.
  await page2.locator('#view-edit-btn').click();
  const wrap2 = page2.locator('.date-field-wrap').last();
  await expect(wrap2.locator('input[type=date]')).toHaveValue('2026-10-01');
  await expect(wrap2.locator('.field-time-check input[type=checkbox]')).toBeChecked();
  await expect(wrap2.locator('.field-time-input')).toHaveValue('14:30');
});

test('time input auto-formats digits into HH:MM (static colon, max 4 digits)', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('TimeMask');
  // Save requires every field to have a value - fill the default Login + Password.
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('time-login');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('time-pass');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Date' }).click();
  const wrap = page.locator('.date-field-wrap').last();
  await wrap.locator('input[type=date]').fill('2026-10-02');
  await wrap.locator('.field-time-check input[type=checkbox]').check();

  const timeInput = wrap.locator('.field-time-input');
  // Digits only in; the colon is inserted automatically after the second digit.
  await timeInput.pressSequentially('0101');
  await expect(timeInput).toHaveValue('01:01');
  // A fifth digit can't be entered - it's dropped, not appended.
  await timeInput.pressSequentially('9');
  await expect(timeInput).toHaveValue('01:01');

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
});

test('an empty date field blocks saving until a valid date is set', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('DateBlock');
  // All other fields carry values, so the ONLY thing blocking Save is the empty date.
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('some-login');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('some-pass');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Date' }).click();

  const saveBtn = page.locator('[data-action="entry-save"]');
  // Name + login are valid, but the date field is empty → Save stays disabled.
  await expect(saveBtn).toHaveClass(/is-incomplete/);

  const wrap = page.locator('.date-field-wrap').last();
  await wrap.locator('input[type=date]').fill('2026-10-03');
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);

  // Clearing the date again disables Save (no empty dates can be persisted).
  await wrap.locator('input[type=date]').fill('');
  await expect(saveBtn).toHaveClass(/is-incomplete/);
});

test('every field must have a value: empty scalar and partial BIP-39 block saving', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  const saveBtn = page.locator('[data-action="entry-save"]');

  // 1) Empty Password (Login filled) → Save blocked; filling it enables Save.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('BlockTest');
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('block-login');
  await expect(saveBtn).toHaveClass(/is-incomplete/); // Password still empty
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('block-pass');
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);

  // 2) Partial BIP-39 (5 of 12 words) → Save blocked; completing all 12 enables it.
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'BIP-39' }).click();
  const words = page.locator('.bip39-word-input');
  for (let i = 0; i < 5; i++) await words.nth(i).fill(`word${i + 1}`);
  await expect(saveBtn).toHaveClass(/is-incomplete/); // only 5/12 filled
  for (let i = 5; i < 12; i++) await words.nth(i).fill(`word${i + 1}`);
  await expect(saveBtn).not.toHaveClass(/is-incomplete/);

  // Saving persists the full phrase.
  await saveBtn.click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
});

test('wrong password cannot decrypt the reopened vault', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');

  const { secret } = await createVault(page);
  await addEntry(page, 'SecretSite');
  const savedHtml = await saveVault(page);
  const reopenPath = writeReopenFile(savedHtml, 'reopen-wrongpw.html');

  const page2 = await context.newPage();
  await page2.goto(reopenPath);
  await page2.locator('#master-password').fill('definitely-wrong');
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();

  await expect(page2.locator('#login-error')).toContainText(/wrong|secret/i);
  await expect(page2.locator('#app-screen')).toBeHidden();
});
