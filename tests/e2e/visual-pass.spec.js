// Visual pass - capture screenshots of the key screens on BOTH ends for the UI/UX review.
// Screenshots land in review-screenshots/ (a stable dir, NOT the Playwright-wiped test-results/).
// These are informational (no hard assertions beyond "the screen is reachable"); the pixel
// review happens by opening the PNGs. Kept separate from the assertion specs so a visual
// regression never fails the logic suite.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, addEntry } from './helpers.js';

const OUT = path.join(process.cwd(), 'review-screenshots');
fs.mkdirSync(OUT, { recursive: true });
const shot = (page, name, fullPage = false) =>
  page.screenshot({ path: path.join(OUT, name), fullPage });

const SVAULT = path.join(process.cwd(), 'test-results', 'ios-test.svault');
const PASSWORD = 'demo-vault-2026';
const SECRET = 'VLTDEM23456789ABCDEF';

test.describe('visual pass: vault', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('login (create) → secret setup → home → entry modal → view modal → settings', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');

    // 1. Login / create screen.
    await shot(page, 'vault-01-login-create.png');

    // 2. Secret key setup.
    await page.locator('#master-password').fill('test-password-123');
    await page.locator('#confirm-password').fill('test-password-123');
    await page.locator('[data-action="create-vault"]').click();
    await expect(page.locator('#secret-setup-modal')).toHaveClass(/active/);
    await shot(page, 'vault-02-secret-setup.png');

    // Finish create (mocked save) → app.
    await page.locator('#secret-saved-check').check();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#secret-continue-btn').click(),
    ]);
    await dl.saveAs(path.join(OUT, 'generated-vault-empty.html'));
    await page.locator('#first-save-modal [data-action="first-save-close"]').first().click();
    await expect(page.locator('#app-screen')).toBeVisible();

    // 3. Home (empty) then with entries.
    await shot(page, 'vault-03-home-empty.png');
    await addEntry(page, 'GitHub');
    await addEntry(page, 'Netflix');
    await addEntry(page, 'Bank Online');
    await shot(page, 'vault-04-home-entries.png');

    // 4. Entry modal (new entry).
    await page.locator('#add-entry-btn').click();
    await expect(page.locator('#entry-modal')).toHaveClass(/active/);
    await shot(page, 'vault-05-entry-modal.png');
    await page.locator('#entry-modal .modal-footer [data-action="entry-close"]').click();

    // 5. View modal (open an entry).
    await page.locator('#entries-list .entry-row').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);
    await shot(page, 'vault-06-view-modal.png');
    await page.locator('#view-modal .modal-footer [data-action="view-close"]').click();

    // 6. Settings.
    await page.locator('[data-action="settings-open"]').click();
    await expect(page.locator('#settings-modal')).toHaveClass(/active/);
    await shot(page, 'vault-07-settings.png');
    await page.locator('#settings-modal .modal-footer [data-action="settings-close"]').click();

    // 7. Folder modal.
    await page.locator('[data-action="folder-new"]').click();
    await expect(page.locator('#folder-modal')).toHaveClass(/active/);
    await shot(page, 'vault-08-folder-modal.png');
  });
});

test.describe('visual pass: iOS viewer', () => {
  test.use({ viewport: { width: 390, height: 844 } }); // iPhone-ish

  test('file → unlock → vault → view modal', async ({ page }) => {
    test.skip(!fs.existsSync(SVAULT), 'ios-test.svault not present');

    // 1. File picker.
    await page.goto('/dist/ios-viewer.html');
    await shot(page, 'ios-01-file.png');

    // 2. Unlock screen.
    await page.setInputFiles('#file-input', SVAULT);
    await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
    await shot(page, 'ios-02-unlock.png');

    // 3. Vault screen.
    await page.locator('#master-password').fill(PASSWORD);
    await page.locator('#secret-key').fill(SECRET);
    await page.locator('[data-action="unlock"]').click();
    await expect(page.locator('#vault-screen')).toHaveClass(/active/);
    await shot(page, 'ios-03-vault.png', true);

    // 4. View modal.
    await page.locator('.entry-card').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);
    await shot(page, 'ios-04-view-modal.png');
  });
});
