import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, addEntry, readDownload } from './helpers.js';

const SVAULT = path.join(process.cwd(), 'test-results', 'ios-test.svault');
const PASSWORD = 'demo-vault-2026';
const SECRET = 'VLTDEM23456789ABCDEF';

test('vault: Export iOS downloads a valid .svault file', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'GitHub');

  // The Export iOS button is present (header).
  await expect(page.locator('[data-action="ios-export"]').first()).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="ios-export"]').first().click(),
  ]);
  const text = await readDownload(download);
  const parsed = JSON.parse(text);
  // Format: { version, vault: { v, salt, iv, iterations, data } }
  expect(parsed.version).toBe(1);
  expect(parsed.vault).toBeTruthy();
  expect(parsed.vault.salt).toBeTruthy();
  expect(parsed.vault.iv).toBeTruthy();
  expect(parsed.vault.data).toBeTruthy();
});

test.beforeAll(() => {
  if (!fs.existsSync(SVAULT)) {
    throw new Error('test-results/ios-test.svault not found - run `node tests/make-svault.mjs` first');
  }
});

test('ios viewer: load .svault → unlock → browse → view entry', async ({ page }) => {
  await page.goto('/dist/ios-viewer.html');

  // File picker screen is active.
  await expect(page.locator('#file-screen')).toHaveClass(/active/);

  // Upload the .svault file.
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
  await expect(page.locator('#file-info')).toContainText('ios-test.svault');
  // Secret key group is shown (the seed vault uses a secret).
  await expect(page.locator('#secret-key-group')).toBeVisible();

  // Unlock.
  await page.locator('#master-password').fill(PASSWORD);
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();

  // Vault screen is active with entries.
  await expect(page.locator('#vault-screen')).toHaveClass(/active/);
  await expect(page.locator('.entry-card').first()).toBeVisible();
  const count = await page.locator('.entry-card').count();
  expect(count).toBeGreaterThan(0);

  // Folders are rendered as chips (the seed has Work + Personal).
  await expect(page.locator('#folder-chips .folder-chip').first()).toBeVisible();

  // Search filters the list.
  await page.locator('#search-input').fill('github');
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('.entry-card .name')).toContainText('GitHub');
  await page.locator('#search-input').fill('');
  await expect(page.locator('.entry-card')).toHaveCount(count);

  // Tag filter chips are present (work, dev, personal, ...).
  await expect(page.locator('#tags-filter-chips .tag-chip').first()).toBeVisible();

  // Sort select is present and works.
  await expect(page.locator('#sort-select')).toBeVisible();

  // Preview field chips are present (URL, Login, Email, ...).
  await expect(page.locator('#view-settings-chips .view-setting-chip').first()).toBeVisible();

  // Pagination is present.
  await expect(page.locator('#pagination-info')).toBeVisible();

  // Open an entry → view modal with fields.
  await page.locator('.entry-card').first().click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  await expect(page.locator('#view-body .view-field').first()).toBeVisible();

  // Sensitive fields are masked with a reveal toggle.
  const masked = page.locator('#view-body .masked-sensitive').first();
  if (await masked.count()) {
    await expect(masked).toHaveClass(/masked-sensitive/);
    await expect(masked).not.toHaveClass(/revealed/);
  }

  // Close the modal.
  await page.locator('[data-action="view-close"]').first().click();
  await expect(page.locator('#view-modal')).not.toHaveClass(/active/);
});

test('ios viewer: secret key input enforces 20-char limit with live formatting', async ({ page }) => {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);

  const input = page.locator('#secret-key');
  // Lowercase + dash are normalized; anything past 20 chars is dropped; grouped in fours.
  await input.fill('abcd-efghijklmnopqrstu');
  expect(await input.inputValue()).toBe('ABCD EFGH IJKL MNOP QRST');

  // A valid 20-char key is grouped in fours, not corrupted.
  await input.fill(SECRET);
  expect(await input.inputValue()).toBe('VLTD EM23 4567 89AB CDEF');
});

test('ios viewer: preview fields allow up to 5 (vertical layout)', async ({ page }) => {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
  await page.locator('#master-password').fill(PASSWORD);
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();
  await expect(page.locator('#vault-screen')).toHaveClass(/active/);

  const chips = page.locator('#view-settings-chips .view-setting-chip');
  expect(await chips.count()).toBeGreaterThanOrEqual(5);

  // Select 5 preview fields - the viewer's vertical layout allows up to 5
  // (the vault's table caps at 2). FIFO must not drop any of the 5.
  for (let i = 0; i < 5; i++) {
    await chips.nth(i).click();
  }
  await expect(page.locator('#view-settings-chips .view-setting-chip.active')).toHaveCount(5);

  // Preview items render on the cards (the first entry has at least one of the selected fields).
  await expect(page.locator('.entry-card .ec-preview-item').first()).toBeVisible();
});

test('ios viewer: folder chips show a folder icon before the name', async ({ page }) => {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
  await page.locator('#master-password').fill(PASSWORD);
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();
  await expect(page.locator('#vault-screen')).toHaveClass(/active/);

  // The seed has Work + Personal folders → each chip carries a 📁 icon before its name.
  const chips = page.locator('#folder-chips .folder-chip');
  const withIcon = page.locator('#folder-chips .folder-chip .folder-chip-icon');
  expect(await withIcon.count()).toBeGreaterThanOrEqual(2);
  // The icon precedes the folder name in the chip.
  const firstChip = chips.filter({ hasText: 'Work' }).first();
  await expect(firstChip.locator('.folder-chip-icon')).toHaveText('📁');
  await expect(firstChip).toContainText('Work');
});

test('ios viewer: wrong password is rejected', async ({ page }) => {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);

  await page.locator('#master-password').fill('wrong-password');
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();

  await expect(page.locator('#login-error')).toContainText('Wrong master password or secret key');
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
});
