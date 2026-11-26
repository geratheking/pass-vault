// Pins the fixes from the 2026-11-20 code review: saved-file doctype + CSP, logout teardown,
// the vault-wide mutation lock, MP-gated import replace, the download fallback link and the
// iOS viewer auto-lock.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, saveVault, addEntry, writeReopenFile, readDownload } from './helpers.js';

const SVAULT = path.join(process.cwd(), 'test-results', 'ios-test.svault');
const IOS_PASSWORD = 'demo-vault-2026';
const IOS_SECRET = 'VLTDEM23456789ABCDEF';

async function slowCrypto(page, delayMs = 400) {
  await page.evaluate((delay) => {
    const subtle = crypto.subtle;
    for (const name of ['importKey', 'deriveKey', 'encrypt', 'decrypt']) {
      const orig = subtle[name].bind(subtle);
      subtle[name] = (...args) => new Promise((resolve, reject) => {
        setTimeout(() => orig(...args).then(resolve, reject), delay);
      });
    }
  }, delayMs);
}

test('saved vault keeps <!DOCTYPE html> (standards mode) and the CSP meta', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'DoctypeEntry');

  const savedHtml = await saveVault(page);
  expect(savedHtml.startsWith('<!DOCTYPE html>')).toBe(true);
  expect(savedHtml).toContain('Content-Security-Policy');

  const page2 = await context.newPage();
  await page2.goto(writeReopenFile(savedHtml, 'reopen-doctype.html'));
  expect(await page2.evaluate(() => document.compatMode)).toBe('CSS1Compat');
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#entries-list')).toContainText('DoctypeEntry');
});

test('logout (auto-lock) tears down decrypted DOM, open editors and state', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'LockedEntry', 'lock-login@example.com', ['locktag']);

  // Leave an editor open with a BIP-39 field and a typed word (not a .field-value-input).
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-name').fill('DraftEntry');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'BIP' }).click();
  await page.locator('.bip39-word-input').first().fill('abandon');

  // Session timer firing = the same path as manual logout.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('vault-session-expired')));
  await expect(page.locator('#login-screen')).toBeVisible();

  const appHtml = await page.locator('#app-screen').evaluate(el => el.innerHTML);
  expect(appHtml).not.toContain('LockedEntry');
  expect(appHtml).not.toContain('locktag');
  await expect(page.locator('.bip39-word-input')).toHaveCount(0);
  await expect(page.locator('#dynamic-fields-container .field-row')).toHaveCount(0);
  await expect(page.locator('#entry-name')).toHaveValue('');
});

test('entry save and folder save that overlap both survive (vault-wide lock)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await slowCrypto(page, 400);

  // Fire an entry save, then - while its read-modify-write is still running - save a folder.
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-name').fill('LockEntry');
  const rows = page.locator('.field-row');
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).locator('input.field-value-input').first().fill(`v-${i}`);
  }
  await page.locator('[data-action="entry-save"]').click();
  await page.locator('[data-action="entry-close"]').first().click();

  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('LockFolder');
  await page.locator('[data-action="folder-save"]').click();

  // Without the shared lock the folder write (which read the pre-entry blob) lands last and
  // drops the entry.
  await expect(page.locator('#folder-list-container')).toContainText('LockFolder');
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('LockEntry');
});

test('import "Replace all" requires the master password; downloads offer a manual link', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'Exported');

  // Export → toast carries the "download again" fallback link.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export"]').first().click(),
  ]);
  const exportPath = path.join(process.cwd(), 'test-results', 'review-fixes-export.json');
  fs.writeFileSync(exportPath, await readDownload(download));
  const link = page.locator('#toast-container .toast-link').last();
  await expect(link).toBeVisible();
  expect(await link.getAttribute('href')).toMatch(/^blob:/);
  expect(await link.getAttribute('download')).toMatch(/^vault-export-.*\.json$/);

  await addEntry(page, 'OnlyLocal');
  await page.setInputFiles('#import-file', exportPath);
  await expect(page.locator('#import-modal')).toHaveClass(/active/);
  await page.locator('[data-action="import-replace"]').click();

  // Nothing replaced until the MP confirm passes.
  await expect(page.locator('#mp-modal')).toHaveClass(/active/);
  await expect(page.locator('#entries-list')).toContainText('OnlyLocal');
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();

  await expect(page.locator('#mp-modal')).not.toHaveClass(/active/);
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('Exported');
  await expect(page.locator('#entries-list')).not.toContainText('OnlyLocal');
});

test('change master password re-keys the vault; the new password opens the saved file', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'Rekeyed');

  await page.locator('[data-action="settings-open"]').click();
  await page.locator('[data-action="change-mp-open"]').click();
  await page.locator('#change-mp-current').fill(password);
  await page.locator('#change-mp-secret').fill(secret);
  await page.locator('#change-mp-new').fill('brand-new-pass-1');
  await page.locator('#change-mp-confirm').fill('brand-new-pass-1');
  await page.locator('#change-mp-confirm-btn').click(); // the button itself must work, not only Enter
  await expect(page.locator('#change-mp-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#toast-container')).toContainText('Master password changed');
  await page.locator('[data-action="settings-close"]').first().click();
  await expect(page.locator('#settings-modal')).not.toHaveClass(/active/);

  const reopen = writeReopenFile(await saveVault(page), 'reopen-rekey.html');
  const page2 = await context.newPage();
  await page2.goto(reopen);
  await page2.locator('#master-password').fill('brand-new-pass-1');
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#entries-list')).toContainText('Rekeyed');
});

test.describe('iOS viewer auto-lock', () => {
  async function unlock(page) {
    await page.clock.install();
    await page.goto('/dist/ios-viewer.html');
    await page.setInputFiles('#file-input', SVAULT);
    await page.locator('#master-password').fill(IOS_PASSWORD);
    await page.locator('#secret-key').fill(IOS_SECRET);
    await page.locator('[data-action="unlock"]').click();
    await expect(page.locator('#vault-screen')).toHaveClass(/active/);
    await expect(page.locator('.entry-card').first()).toBeVisible();
  }

  async function setHidden(page, hidden) {
    await page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  }

  test('a short background trip stays unlocked; >60s in the background locks', async ({ page }) => {
    await unlock(page);

    await setHidden(page, true);
    await page.clock.fastForward(10_000);
    await setHidden(page, false);
    await expect(page.locator('#vault-screen')).toHaveClass(/active/);

    await setHidden(page, true);
    await page.clock.fastForward(61_000);
    await setHidden(page, false);
    await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
    await expect(page.locator('#entries-list .entry-card')).toHaveCount(0);
    // The loaded file is kept - only the credentials are needed again.
    await expect(page.locator('#file-info')).toContainText('ios-test.svault');
  });

  test('idle for the vault auto-logout time (default 1h) locks', async ({ page }) => {
    await unlock(page);
    await page.clock.fastForward(3600_000 + 10_000);
    await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
    await expect(page.locator('#entries-list .entry-card')).toHaveCount(0);
  });
});

// ---- 2026-11-21 follow-ups ----

async function newFolder(page, name) {
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill(name);
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);
}

function folderCount(page, name) {
  return page.locator('.folder-sidebar-item', { hasText: name }).locator('.folder-sidebar-count');
}

test('batch "Move to folder" is a real move: the entry leaves its previous folder', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Mover');
  await newFolder(page, 'FolderA');
  await newFolder(page, 'FolderB');

  const optionValue = async (name) =>
    page.locator('#batch-move-select option', { hasText: name }).getAttribute('value');

  await page.locator('.row-select').first().check();
  await page.locator('#batch-move-select').selectOption(await optionValue('FolderA'));
  await expect(folderCount(page, 'FolderA')).toHaveText('1');

  await page.locator('.row-select').first().check();
  await page.locator('#batch-move-select').selectOption(await optionValue('FolderB'));
  await expect(folderCount(page, 'FolderB')).toHaveText('1');
  await expect(folderCount(page, 'FolderA')).toHaveText('0');
});

test('assigning an entry in the folder modal moves it out of its old folder', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Shared');

  // FolderA gets the entry via manual assign.
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('FolderA');
  await page.locator('#folder-assign-search').fill('Shared');
  await page.locator('[data-action="folder-assign-add"]').first().click();
  await page.locator('[data-action="folder-save"]').click();
  await expect(folderCount(page, 'FolderA')).toHaveText('1');

  // FolderB: the result list says where the entry is now; saving moves it.
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('FolderB');
  await page.locator('#folder-assign-search').fill('Shared');
  await expect(page.locator('#folder-assign-results')).toContainText('moves from FolderA');
  await page.locator('[data-action="folder-assign-add"]').first().click();
  await page.locator('[data-action="folder-save"]').click();
  await expect(folderCount(page, 'FolderB')).toHaveText('1');
  await expect(folderCount(page, 'FolderA')).toHaveText('0');
});

test('settings no longer offer 100 000 iterations', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  const values = await page.locator('#setting-iterations option').evaluateAll(os => os.map(o => o.value));
  expect(values).not.toContain('100000');
  expect(values).toContain('300000');
});

// ---- 2026-11-21 (2): single key derivation, folder + entries delete ----

test('saves reuse the login key derivation: no PBKDF2 during normal edits', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  const reopen = writeReopenFile(await saveVault(page), 'reopen-kdf.html');

  const page2 = await context.newPage();
  await stubFsApi(page2);
  await page2.goto(reopen);
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#app-screen')).toBeVisible();

  // Count PBKDF2 derivations from here on.
  await page2.evaluate(() => {
    window.__derives = 0;
    const subtle = crypto.subtle;
    const orig = subtle.deriveKey.bind(subtle);
    subtle.deriveKey = (...args) => { window.__derives++; return orig(...args); };
  });
  await addEntry(page2, 'NoKdf1');
  await addEntry(page2, 'NoKdf2');
  await newFolder(page2, 'NoKdfFolder');
  expect(await page2.evaluate(() => window.__derives)).toBe(0);

  // Still decryptable after reopening (same salt, fresh IVs).
  const page3 = await context.newPage();
  await page3.goto(writeReopenFile(await saveVault(page2), 'reopen-kdf-2.html'));
  await page3.locator('#master-password').fill(password);
  await page3.locator('#secret-key').fill(secret);
  await page3.locator('[data-action="login"]').click();
  await expect(page3.locator('.entry-card')).toHaveCount(2);
});

test('deleting a folder can also delete its entries (MP-confirmed)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'GoesAway');
  await addEntry(page, 'Stays');

  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('Doomed');
  await page.locator('#folder-assign-search').fill('GoesAway');
  await page.locator('[data-action="folder-assign-add"]').first().click();
  await page.locator('[data-action="folder-save"]').click();
  await expect(folderCount(page, 'Doomed')).toHaveText('1');

  const item = page.locator('.folder-sidebar-item', { hasText: 'Doomed' });
  await item.hover();
  await item.locator('[data-action="folder-delete"]').click();
  await expect(page.locator('#folder-delete-modal')).toHaveClass(/active/);
  await expect(page.locator('#folder-delete-all-btn')).toHaveText('Delete folder and 1 entry');
  await page.locator('[data-action="folder-delete-all"]').click();

  await expect(page.locator('#mp-modal')).toHaveClass(/active/);
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();

  await expect(page.locator('.folder-sidebar-item')).toHaveCount(0);
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('Stays');
  await expect(page.locator('#entries-list')).not.toContainText('GoesAway');
});
