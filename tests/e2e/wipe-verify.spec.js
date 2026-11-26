import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, saveVault, addEntry, writeReopenFile } from './helpers.js';

test('wipe: removes entries, keeps password/key; stays on home; save → reopen works', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');

  const { password, secret } = await createVault(page);
  await addEntry(page, 'GitHub');
  await addEntry(page, 'GitLab');
  await expect(page.locator('#entries-list')).toContainText('GitHub');

  // Open settings → Wipe → MP confirm modal
  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);
  await page.locator('[data-action="wipe"]').click();
  await expect(page.locator('#mp-modal')).toHaveClass(/active/);

  // Wrong password → rejected, nothing deleted
  await page.locator('#mp-input').fill('wrong-password');
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();
  await expect(page.locator('#mp-modal')).toHaveClass(/active/);
  await expect(page.locator('#entries-list')).toContainText('GitHub');
  // Wait for the failed attempt to settle (error toast) before retrying.
  await expect(page.locator('#toast-container')).toContainText(/Wrong master password/i);

  // Correct credentials → wipe
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();

  // Settings closed, still on home (no logout), 0 entries
  await expect(page.locator('#settings-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#mp-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#login-screen')).toBeHidden();
  await expect(page.locator('#app-screen')).toBeVisible();
  await expect(page.locator('#entries-list .entry-card')).toHaveCount(0);
  await expect(page.locator('#entries-list')).toContainText('No entries yet');

  // File not linked → unsaved-changes pill visible
  await expect(page.locator('#dirty-pill')).toBeVisible();

  // Save File → saved without entries but still encrypted
  const savedHtml = await saveVault(page);
  await expect(page.locator('#dirty-pill')).toBeHidden();

  const reopenPath = writeReopenFile(savedHtml, 'reopen-wipe.html');
  const page2 = await context.newPage();
  await page2.goto(reopenPath);
  // Still a user vault → login required (not Create)
  await expect(page2.locator('#secret-key-group')).toBeVisible();
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#app-screen')).toBeVisible();
  await expect(page2.locator('#entries-list .entry-card')).toHaveCount(0);

  // Wrong password still rejected (data still encrypted)
  const page3 = await context.newPage();
  await page3.goto(reopenPath);
  await page3.locator('#master-password').fill('definitely-wrong');
  await page3.locator('#secret-key').fill(secret);
  await page3.locator('[data-action="login"]').click();
  await expect(page3.locator('#login-error')).toContainText(/wrong|secret/i);
});
