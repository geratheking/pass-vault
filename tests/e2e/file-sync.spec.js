// Vault file on disk: idle auto-save, changed-elsewhere check, read-back verify, damaged files.
import { test, expect } from '@playwright/test';
import {
  installFakeFs, touchFakeFile, stubFsApi, createVault, createLinkedVault, login, addEntry, saveVault, writeReopenFile,
} from './helpers.js';

async function enableAutoSave(page, seconds = '60') {
  await page.locator('[data-action="settings-open"]').click();
  await page.locator('#setting-autosave').selectOption(seconds);
  await page.locator('[data-action="settings-save"]').click();
  await expect(page.locator('.toast', { hasText: 'Settings updated' }).first()).toBeVisible();
}

// Names of the entries stored in the vault file on the fake disk (opened and unlocked in a new tab).
async function entriesOnDisk(context, disk, creds, name = 'my-vault.html') {
  const check = await context.newPage();
  await check.goto(writeReopenFile(disk.get(name), `check-${Date.now()}.html`));
  await login(check, creds);
  const text = (await check.locator('#entries-list').textContent()) || '';
  await check.close();
  return text;
}

const writesStarted = (page) => page.evaluate(() => window.__fsStarted);

// The same vault file open in two tabs, both unlocked and linked to it (one Save File each).
async function twoTabsOnOneFile(context, page, disk) {
  await page.goto('/dist/vault-generator.html');
  const creds = await createLinkedVault(page);
  await addEntry(page, 'Base');
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#dirty-pill')).toHaveClass(/hidden/);
  const url = writeReopenFile(disk.get('my-vault.html'), 'two-tabs.html');
  await page.close();

  const tabs = [];
  for (let i = 0; i < 2; i++) {
    const t = await context.newPage();
    await t.goto(url);
    await login(t, creds);
    await t.locator('[data-action="save-file"]').click();
    await expect(t.locator('.toast', { hasText: 'Saved and linked' }).first()).toBeVisible();
    tabs.push(t);
  }
  const [tabA, tabB] = tabs;
  await addEntry(tabA, 'FromTabA');
  await tabA.locator('[data-action="save-file"]').click();
  await expect(tabA.locator('#dirty-pill')).toHaveClass(/hidden/);
  await addEntry(tabB, 'FromTabB');
  return { tabA, tabB, creds };
}

// ---- Auto-save --------------------------------------------------------------------------------

test('auto-save runs only after the chosen time without any user activity', async ({ context, page }) => {
  await installFakeFs(context, new Map());
  await page.clock.install();
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);
  await enableAutoSave(page, '60');
  await addEntry(page, 'Alpha');
  const before = await writesStarted(page);

  // Still working 40 s later: the wait starts over from this activity.
  await page.clock.fastForward(40_000);
  await page.mouse.move(200, 200);
  await page.mouse.move(220, 240);
  await page.clock.fastForward(25_000);
  expect(await writesStarted(page)).toBe(before);
  await expect(page.locator('#dirty-pill')).toBeVisible();

  // 60 s with no activity → saved, and the status bar keeps saying so after the toast is gone.
  await page.clock.fastForward(40_000);
  await expect(page.locator('.toast', { hasText: 'Auto-saved' }).first()).toBeVisible();
  await expect(page.locator('#dirty-pill')).toBeHidden();
  await expect(page.locator('#saved-note')).toContainText('auto-saved at');

  // A new change replaces it with "unsaved changes".
  await addEntry(page, 'Beta');
  await expect(page.locator('#saved-note')).toBeHidden();
  await expect(page.locator('#dirty-pill')).toBeVisible();
});

test('QA-01 an edit saved while auto-save is writing stays unsaved, then lands in the file', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  await page.clock.install();
  await page.goto('/dist/vault-generator.html');
  const creds = await createLinkedVault(page);
  await enableAutoSave(page, '60');
  await addEntry(page, 'Alpha');

  // Auto-save starts; its write is slow (held in close()).
  await page.evaluate(() => window.__fsHold());
  const started = await writesStarted(page);
  await page.clock.fastForward(61_000);
  await expect.poll(() => writesStarted(page)).toBe(started + 1);

  // Another entry is saved while that write is still running.
  await addEntry(page, 'Beta');
  await page.evaluate(() => window.__fsOpen());
  await expect(page.locator('.toast', { hasText: 'Auto-saved' }).first()).toBeVisible();
  await expect(page.locator('#dirty-pill'), 'Beta is not in the file yet').toBeVisible();

  await page.clock.fastForward(61_000);
  await expect(page.locator('#dirty-pill')).toBeHidden();
  expect(await entriesOnDisk(context, disk, creds)).toContain('Beta');
});

test('auto-save never overwrites a file changed elsewhere: it pauses and says so', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  const { tabA, tabB } = await twoTabsOnOneFile(context, page, disk);
  await tabB.clock.install();
  await enableAutoSave(tabB, '60');
  const onDisk = disk.get('my-vault.html');

  await tabB.clock.fastForward(61_000);
  await expect(tabB.locator('.toast.error', { hasText: 'Auto-save paused' })).toBeVisible();
  await expect(tabB.locator('#file-indicator')).toHaveText('⚠ file changed on disk');
  await expect(tabB.locator('#dirty-pill')).toBeVisible();
  expect(disk.get('my-vault.html')).toBe(onDisk);
  await tabA.close();
});

// ---- Before every write: was the file changed elsewhere? --------------------------------------

test('QA-02 second tab: Save asks first; Cancel keeps the other tab\'s save on disk', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  const { tabB, creds } = await twoTabsOnOneFile(context, page, disk);

  await tabB.locator('[data-action="save-file"]').click();
  await expect(tabB.locator('#confirm-modal')).toHaveClass(/active/);
  await expect(tabB.locator('#confirm-title')).toHaveText('The vault file has changed');
  await expect(tabB.locator('#confirm-footer .btn')).toHaveText(['Cancel', 'Reload newer file', 'Save as copy', 'Overwrite']);
  await expect(tabB.locator('#confirm-footer .btn').first()).toBeFocused();

  await tabB.locator('#confirm-footer .btn', { hasText: 'Cancel' }).click();
  await expect(tabB.locator('#dirty-pill')).toBeVisible();
  const text = await entriesOnDisk(context, disk, creds);
  expect(text).toContain('FromTabA');
  expect(text).not.toContain('FromTabB');
});

test('QA-02 second tab: "Reload newer file" shows the file\'s data; the next save is clean', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  const { tabB, creds } = await twoTabsOnOneFile(context, page, disk);

  await tabB.locator('[data-action="save-file"]').click();
  await tabB.locator('#confirm-footer .btn', { hasText: 'Reload newer file' }).click();
  await expect(tabB.locator('.toast', { hasText: 'Loaded the newer file' })).toBeVisible();
  await expect(tabB.locator('#entries-list')).toContainText('FromTabA');
  await expect(tabB.locator('#entries-list')).not.toContainText('FromTabB');
  await expect(tabB.locator('#dirty-pill')).toBeHidden();

  // In sync with the file again: the next change saves without asking.
  await addEntry(tabB, 'AfterReload');
  await tabB.locator('[data-action="save-file"]').click();
  await expect(tabB.locator('#dirty-pill')).toBeHidden();
  await expect(tabB.locator('#confirm-modal')).not.toHaveClass(/active/);
  const text = await entriesOnDisk(context, disk, creds);
  expect(text).toContain('FromTabA');
  expect(text).toContain('AfterReload');
});

test('QA-02 second tab: "Save as copy" keeps both files and links the copy', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  const { tabB, creds } = await twoTabsOnOneFile(context, page, disk);

  await tabB.evaluate(() => { window.__pickName = 'my-vault (copy).html'; });
  await tabB.locator('[data-action="save-file"]').click();
  await tabB.locator('#confirm-footer .btn', { hasText: 'Save as copy' }).click();
  await expect(tabB.locator('#file-indicator')).toHaveText('🔗 my-vault (copy).html');
  await expect(tabB.locator('#dirty-pill')).toBeHidden();
  expect(await entriesOnDisk(context, disk, creds)).toContain('FromTabA');
  expect(await entriesOnDisk(context, disk, creds, 'my-vault (copy).html')).toContain('FromTabB');
});

test('QA-02 second tab: "Overwrite" replaces the newer file on purpose', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  const { tabB, creds } = await twoTabsOnOneFile(context, page, disk);

  await tabB.locator('[data-action="save-file"]').click();
  await tabB.locator('#confirm-footer .btn', { hasText: 'Overwrite' }).click();
  await expect(tabB.locator('#dirty-pill')).toBeHidden();
  const text = await entriesOnDisk(context, disk, creds);
  expect(text).toContain('FromTabB');
  expect(text).not.toContain('FromTabA');
});

test('a file only touched (same data, new timestamp) is not a conflict', async ({ context, page }) => {
  const disk = new Map();
  await installFakeFs(context, disk);
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);
  await addEntry(page, 'One');
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#dirty-pill')).toHaveClass(/hidden/);

  touchFakeFile(disk, 'my-vault.html'); // e.g. a sync app rewrote the same bytes
  await addEntry(page, 'Two');
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#dirty-pill')).toHaveClass(/hidden/);
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
});

// ---- After every write: read it back ------------------------------------------------------------

test('a save whose file reads back different is reported as failed, not as saved', async ({ context, page }) => {
  await installFakeFs(context, new Map());
  await page.clock.install();
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);
  await enableAutoSave(page, '60');
  await addEntry(page, 'Checked');

  await page.evaluate(() => { window.__fsCorrupt = true; });
  await page.clock.fastForward(61_000);
  await expect(page.locator('.toast.error', { hasText: 'Auto-save failed (the file read back after saving does not match)' })).toBeVisible();
  await expect(page.locator('#file-indicator')).toHaveText('⚠ auto-save failed');
  await expect(page.locator('#dirty-pill')).toBeVisible();

  // Save File reports it too, then offers another location.
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('.toast.error', { hasText: 'Could not write to my-vault.html (the file read back after saving does not match)' })).toBeVisible();

  // Once writes land intact again, a save clears it.
  await page.evaluate(() => { window.__fsCorrupt = false; });
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#file-indicator')).toHaveText('🔗 my-vault.html');
  await expect(page.locator('#dirty-pill')).toBeHidden();
});

// ---- Damaged file ------------------------------------------------------------------------------

test('QA-06 a vault with a damaged data block is reported as damaged, never offered as a new vault', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Important');
  const html = await saveVault(page);
  // One character lost from the JSON wrapper (sync conflict, editor, partial copy...).
  const damaged = html.replace(/("data":"[A-Za-z0-9+/=]+")\}/, '$1');
  expect(damaged).not.toBe(html);

  const p = await context.newPage();
  await p.goto(writeReopenFile(damaged, 'damaged.html'));
  await expect(p.locator('#login-hint')).toContainText('This vault file is damaged');
  await expect(p.locator('#login-form')).toBeHidden();
  await expect(p.locator('[data-action="create-vault"]')).toHaveCount(0);
  await expect(p.locator('#login-hint')).not.toContainText('create your encrypted version');
});

test('the empty master file is still offered as a new vault', async ({ page }) => {
  await page.goto('/dist/vault-generator.html');
  await expect(page.locator('[data-action="create-vault"]')).toBeVisible();
  await expect(page.locator('#login-form')).toBeVisible();
});
