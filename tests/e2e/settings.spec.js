import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, saveVault, writeReopenFile, installFakeFs, createLinkedVault } from './helpers.js';

async function autosaveOffered(page) {
  return page.locator('#setting-autosave option:not([disabled])').evaluateAll(opts => opts.map(o => o.value));
}

test('auto-save offers only times shorter than auto-logout; a shorter auto-logout turns it off', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  const warn = page.locator('#autosave-warn');
  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);

  // Defaults: auto-logout 1h → Off / 1 / 5 / 10 min, no warning.
  await expect(warn).toBeHidden();
  await expect(page.locator('#setting-autosave').locator('xpath=ancestor::*[contains(@class,"settings-row")][1]').locator('.help-icon')).toHaveCount(0);
  expect(await autosaveOffered(page)).toEqual(['0', '60', '300', '600']);

  // Auto-logout 5 min → only 1 min is left; an untouched Off shows no warning.
  await page.locator('#setting-timeout').selectOption('300');
  expect(await autosaveOffered(page)).toEqual(['0', '60']);
  await expect(warn).toBeHidden();

  // Never logs out → every option again.
  await page.locator('#setting-timeout').selectOption('0');
  expect(await autosaveOffered(page)).toEqual(['0', '60', '300', '600']);

  // 10 min auto-save, then auto-logout shortened to 5 min → auto-save reset to Off, with a warning.
  await page.locator('#setting-timeout').selectOption('3600');
  await page.locator('#setting-autosave').selectOption('600');
  await page.locator('#setting-timeout').selectOption('300');
  await expect(page.locator('#setting-autosave')).toHaveValue('0');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('Auto-save was set to Off');
  await expect(warn).toContainText('auto-logout (5 min)');

  // Picking an auto-save value again clears the warning.
  await page.locator('#setting-autosave').selectOption('60');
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

  // Save path, then verify it survives a full reload.
  await page.locator('#setting-timeout').selectOption('900');
  await page.locator('#setting-autosave').selectOption('600');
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
  await expect(page2.locator('#setting-autosave')).toHaveValue('600');
  await expect(page2.locator('#setting-timeout')).toHaveValue('900');
  await expect(page2.locator('#autosave-warn')).toBeHidden();
});

test('linked tab: auto-save hint stays hidden when auto-save is on', async ({ page, context }) => {
  await installFakeFs(context, new Map());
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);

  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);
  await page.locator('#setting-autosave').selectOption('60');
  await expect(page.locator('#autosave-link-hint')).toBeHidden();
});

test('unlinked tab: auto-save hint explains the download-only limitation', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('[data-action="settings-open"]').click();
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);
  const hint = page.locator('#autosave-link-hint');
  await expect(hint).toBeHidden();

  await page.locator('#setting-autosave').selectOption('60');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('can only download copies');

  await page.locator('#setting-autosave').selectOption('0');
  await expect(hint).toBeHidden();
});

test('file indicator: download-only browser shows download wording', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await expect(page.locator('#file-indicator')).toHaveText('saves as download');
  await expect(page.locator('#file-indicator-help')).toHaveAttribute('data-tooltip', /files\.\n«Save File» downloads a new copy/);
});

test('file indicator: linked tab shows the linked file name', async ({ page, context }) => {
  await installFakeFs(context, new Map());
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);

  await expect(page.locator('#file-indicator')).toHaveText('🔗 my-vault.html');
  await expect(page.locator('#file-indicator-help')).toHaveAttribute('data-tooltip', /writes straight into it/);
});
