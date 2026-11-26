import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, saveVault, writeReopenFile } from './helpers.js';

test('autosave warning appears live on select change, before saving', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  const warn = page.locator('#autosave-warn');
  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);

  // Defaults: auto-logout 1h, auto-save off → no warning.
  await expect(warn).toBeHidden();

  // Auto-save 1h alone is not a conflict (timeout is not shorter than it).
  await page.locator('#setting-autosave').selectOption('3600');
  await expect(warn).toBeHidden();

  // Shorten auto-logout to 15m → warning appears immediately, before any save.
  await page.locator('#setting-timeout').selectOption('900');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('Auto-logout (15 min) is shorter than the auto-save interval (1 hour)');

  // Lengthen auto-logout again → warning disappears immediately.
  await page.locator('#setting-timeout').selectOption('86400');
  await expect(warn).toBeHidden();
});

test('cancel discards changes; save persists them across reload', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // Cancel path: change auto-save, close via ✕ → values restored on reopen.
  await page.locator('[data-action="settings-open"]').click();
  await page.locator('#setting-autosave').selectOption('300');
  await page.locator('#settings-modal .modal-header [data-action="settings-close"]').click();
  await expect(page.locator('#settings-modal')).not.toHaveClass(/active/);
  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#setting-autosave')).toHaveValue('0');

  // Save path: set a conflicting pair, save, then verify it survives a full reload.
  await page.locator('#setting-autosave').selectOption('3600');
  await page.locator('#setting-timeout').selectOption('900');
  await expect(page.locator('#autosave-warn')).toBeVisible();
  await page.locator('[data-action="settings-save"]').click();
  await expect(page.locator('#settings-modal')).not.toHaveClass(/active/);

  const savedHtml = await saveVault(page);
  const reopenPath = writeReopenFile(savedHtml, 'reopen-settings.html');
  const page2 = await context.newPage();
  await page2.goto(reopenPath);
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#app-screen')).toBeVisible();

  await page2.locator('[data-action="settings-open"]').click();
  await expect(page2.locator('#setting-autosave')).toHaveValue('3600');
  await expect(page2.locator('#setting-timeout')).toHaveValue('900');
  await expect(page2.locator('#autosave-warn')).toBeVisible();
});
