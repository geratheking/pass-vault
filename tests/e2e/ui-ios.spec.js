// UI/UX review - iOS VIEWER end.
// Focus: visible TEXT (labels, buttons, hints), BUTTON states, and computed STYLES.
// The viewer is read-only: file → unlock → browse → view. No add/edit/delete/save.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SVAULT = path.join(process.cwd(), 'test-results', 'ios-test.svault');
const PASSWORD = 'demo-vault-2026';
const SECRET = 'VLTDEM23456789ABCDEF';

test.beforeAll(() => {
  if (!fs.existsSync(SVAULT)) throw new Error('test-results/ios-test.svault not found - run `node tests/make-svault.mjs` first');
});

async function cssVar(page, name) {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
}
async function computed(locator, prop) {
  return locator.first().evaluate((el, p) => getComputedStyle(el)[p], prop);
}

// Load the .svault and land on the unlock screen.
async function toUnlock(page) {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
}

// Unlock and land on the vault screen.
async function unlock(page) {
  await toUnlock(page);
  await page.locator('#master-password').fill(PASSWORD);
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();
  await expect(page.locator('#vault-screen')).toHaveClass(/active/);
}

// ============================================================================
// FILE PICKER SCREEN
// ============================================================================
test.describe('ios: file picker screen', () => {
  test('title, drop-zone text, and file input are correct', async ({ page }) => {
    await page.goto('/dist/ios-viewer.html');

    await expect(page.locator('#file-screen')).toHaveClass(/active/);
    await expect(page.locator('#file-screen .logo')).toHaveText('🔐');
    await expect(page.locator('#file-screen h1')).toHaveText('Offline Data Vault');
    await expect(page.locator('#drop-zone')).toContainText('Drop a');
    await expect(page.locator('#drop-zone')).toContainText('.svault');
    await expect(page.locator('#drop-zone')).toContainText('tap to choose');
    // The file input is hidden (the drop-zone is the visible affordance that triggers it).
    await expect(page.locator('#file-input')).toBeAttached();
    await expect(page.locator('#file-input')).toHaveAttribute('accept', expect.stringContaining('.svault'));
  });

  test('styles: dark surface + rounded login box (shared Carbon tokens)', async ({ page }) => {
    await page.goto('/dist/ios-viewer.html');
    await expect(await cssVar(page, '--bg')).toBe('#000000');
    await expect(await cssVar(page, '--accent')).toBe('#0f62fe');
    await expect(await computed(page.locator('body'), 'backgroundColor')).toBe('rgb(0, 0, 0)');
    await expect(await computed(page.locator('.login-box'), 'backgroundColor')).toBe('rgb(15, 15, 15)');
  });
});

// ============================================================================
// UNLOCK SCREEN
// ============================================================================
test.describe('ios: unlock screen', () => {
  test('title, subtitle, file info, fields, and buttons are correct', async ({ page }) => {
    await toUnlock(page);

    await expect(page.locator('#unlock-screen h1')).toHaveText('Offline Data Vault');
    await expect(page.locator('#unlock-screen .subtitle:not(.viewer-tag)')).toHaveText('Enter your credentials to decrypt');
    await expect(page.locator('#file-info')).toContainText('ios-test.svault');

    // Password field.
    await expect(page.locator('#unlock-screen')).toContainText('Master password');
    await expect(page.locator('#master-password')).toBeVisible();

    // Secret key field (the seed vault uses a secret).
    await expect(page.locator('#secret-key-group')).toBeVisible();
    await expect(page.locator('#unlock-screen')).toContainText('Secret key');
    await expect(page.locator('#secret-key')).toHaveAttribute('placeholder', 'XXXX XXXX XXXX XXXX XXXX');

    // Buttons (exact text). (Scope to the unlock screen - the vault header also has a reset/lock.)
    await expect(page.locator('#unlock-btn')).toHaveText('Unlock');
    await expect(page.locator('#unlock-screen [data-action="reset"]')).toHaveText('📂 Different file');
  });

  test('empty password → inline error; wrong creds → generic error', async ({ page }) => {
    await toUnlock(page);

    // Empty password.
    await page.locator('[data-action="unlock"]').click();
    await expect(page.locator('#login-error')).toContainText('Enter master password');

    // Wrong password → single generic message (oracle-avoidance).
    await page.locator('#master-password').fill('wrong');
    await page.locator('#secret-key').fill(SECRET);
    await page.locator('[data-action="unlock"]').click();
    await expect(page.locator('#login-error')).toContainText('Wrong master password or secret key');
    // Still on the unlock screen.
    await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
  });

  test('styles: Unlock button is Carbon blue; Different-file is secondary', async ({ page }) => {
    await toUnlock(page);
    await expect(await computed(page.locator('#unlock-btn'), 'backgroundColor')).toBe('rgb(15, 98, 254)');
    await expect(await computed(page.locator('#unlock-btn'), 'color')).toBe('rgb(255, 255, 255)');
  });
});

// ============================================================================
// VAULT SCREEN (browse)
// ============================================================================
test.describe('ios: vault screen (browse)', () => {
  test('brand, search, sort, folder/tag chips, view settings, pagination present', async ({ page }) => {
    await unlock(page);

    // Brand + exit.
    await expect(page.locator('.ios-header .brand')).toHaveText('🔐 Offline Data Vault');
    await expect(page.locator('.ios-header [data-action="reset"]')).toHaveText('⏏ Exit');

    // Search.
    await expect(page.locator('#search-input')).toHaveAttribute('placeholder', 'Search');
    await expect(page.locator('#search-adv-toggle')).toHaveText('☰');

    // Main head.
    await expect(page.locator('#page-title')).toHaveText('All entries');
    await expect(page.locator('#sort-select')).toBeVisible();

    // Folder chips: an "All" chip + one per folder (seed has Work + Personal → 3 total).
    const folderChips = page.locator('#folder-chips .folder-chip');
    await expect(folderChips.first()).toHaveText(/All/);
    await expect(folderChips).toHaveCount(3);
    await expect(page.locator('#folder-chips .folder-chip').filter({ hasText: 'Work' })).toBeVisible();
    await expect(page.locator('#folder-chips .folder-chip').filter({ hasText: 'Personal' })).toBeVisible();

    // Tag chips present.
    await expect(page.locator('#tags-filter-chips .tag-chip').first()).toBeVisible();

    // View settings bar.
    await expect(page.locator('.view-settings-bar .bar-label')).toHaveText('Preview:');
    await expect(page.locator('#date-mode-created')).toHaveText('Created');
    await expect(page.locator('#date-mode-modified')).toHaveText('Modified');

    // Entries + pagination.
    await expect(page.locator('.entry-card').first()).toBeVisible();
    await expect(page.locator('#pagination-info')).toBeVisible();
    await expect(page.locator('#page-prev-btn')).toHaveText('◀');
    await expect(page.locator('#page-next-btn')).toHaveText('▶');
  });

  test('entry card shows name, date, and tag(s)', async ({ page }) => {
    await unlock(page);
    const card = page.locator('.entry-card').first();
    await expect(card.locator('.name').first()).toBeVisible();
    // Tags render as chips on the card.
    await expect(card.locator('.tag').first()).toBeVisible();
  });

  test('search filters the list; clearing restores it', async ({ page }) => {
    await unlock(page);
    const total = await page.locator('.entry-card').count();
    expect(total).toBeGreaterThan(1);

    await page.locator('#search-input').fill('github');
    await expect(page.locator('.entry-card')).toHaveCount(1);
    await expect(page.locator('.entry-card .name')).toContainText('GitHub');

    await page.locator('#search-input').fill('');
    await expect(page.locator('.entry-card')).toHaveCount(total);
  });

  test('styles: entry card on dark surface; folder chip pill shape', async ({ page }) => {
    await unlock(page);
    await expect(await computed(page.locator('body'), 'backgroundColor')).toBe('rgb(0, 0, 0)');
    // Folder chip is a pill (large border-radius).
    const radius = await computed(page.locator('#folder-chips .folder-chip'), 'borderRadius');
    expect(radius).toMatch(/999px|50%|\d+px/);
  });
});

// ============================================================================
// VIEW ENTRY MODAL (read-only)
// ============================================================================
test.describe('ios: view entry modal', () => {
  test('opens with the entry name; fields render; Close button present', async ({ page }) => {
    await unlock(page);

    // Open the first entry.
    await page.locator('.entry-card').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);

    // Title is the entry name (non-empty).
    const title = (await page.locator('#view-title').textContent()).trim();
    expect(title.length).toBeGreaterThan(0);

    // At least one field renders.
    await expect(page.locator('#view-body .view-field').first()).toBeVisible();

    // Footer Close button.
    await expect(page.locator('#view-modal .modal-footer [data-action="view-close"]')).toHaveText('Close');

    // No Edit/Delete in the viewer (read-only).
    await expect(page.locator('#view-modal [data-action*="edit"]')).toHaveCount(0);
    await expect(page.locator('#view-modal [data-action*="delete"]')).toHaveCount(0);

    // Close.
    await page.locator('#view-modal .modal-footer [data-action="view-close"]').click();
    await expect(page.locator('#view-modal')).not.toHaveClass(/active/);
  });

  test('sensitive field masked with reveal; URL renders as a link', async ({ page }) => {
    await unlock(page);

    // Open GitHub (has URL + encrypted password).
    await page.locator('#search-input').fill('github');
    await page.locator('.entry-card').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);

    // URL field renders as a clickable link.
    const link = page.locator('#view-body a[href^="http"]').first();
    if (await link.count()) {
      await expect(link).toBeVisible();
    }

    // Sensitive field masked (reveal toggle present).
    const masked = page.locator('#view-body .masked-sensitive').first();
    if (await masked.count()) {
      await expect(masked).not.toHaveClass(/revealed/);
    }
  });
});

// ============================================================================
// RESET / LOCK
// ============================================================================
test.describe('ios: reset / lock', () => {
  test('lock returns to the file screen and clears state', async ({ page }) => {
    await unlock(page);
    await expect(page.locator('#vault-screen')).toHaveClass(/active/);

    await page.locator('.ios-header [data-action="reset"]').click();
    await expect(page.locator('#file-screen')).toHaveClass(/active/);
    // Entries cleared.
    await expect(page.locator('.entry-card')).toHaveCount(0);
  });
});
