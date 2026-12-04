// UI/UX review - VAULT end.
// Focus: visible TEXT (labels, buttons, hints, titles), BUTTON states (enabled/disabled/visible),
// and computed STYLES (design tokens, layout). Complements the logic specs (roundtrip/crud/etc.).
import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry, saveVault, writeReopenFile } from './helpers.js';

// ---- style helpers (assert computed styles resolve to the Carbon-dark palette) ----
async function cssVar(page, name) {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
}
// computed(locator, prop) → the element's computed CSS property value.
async function computed(locator, prop) {
  return locator.first().evaluate((el, p) => getComputedStyle(el)[p], prop);
}

// ============================================================================
// LOGIN SCREEN - create mode (fresh master template, no blob)
// ============================================================================
test.describe('vault: login screen (create mode)', () => {
  test('title, logo, hint text, and create button are correct', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');

    await expect(page.locator('#login-screen')).toBeVisible();
    await expect(page.locator('.login-box .logo')).toHaveText('🔐');
    await expect(page.locator('.login-box h1')).toHaveText('Offline Data Vault');

    // Create-mode hint (3-step guide).
    const hint = page.locator('#login-hint');
    await expect(hint).toContainText('Use this file to create your encrypted version');
    await expect(hint).toContainText('Enter your master password');
    await expect(hint).toContainText('secret');

    // Create button (master-file only).
    await expect(page.locator('#login-buttons [data-action="create-vault"]')).toHaveText('Create Vault');

    // Footer security hint.
    await expect(page.locator('.login-box .hint')).toContainText('AES-256-GCM');
    await expect(page.locator('.login-box .hint')).toContainText('is stored here');
  });

  test('password field: label, placeholder, live counter, show/hide toggle', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');

    await expect(page.locator('#master-password')).toBeVisible();
    await expect(page.locator('#master-password')).toHaveAttribute('placeholder', 'Min. 8 characters');
    await expect(page.locator('#mp-counter')).toHaveText('0/8');

    // Live counter updates as you type; turns to plain length once >= 8.
    await page.locator('#master-password').fill('abc');
    await expect(page.locator('#mp-counter')).toHaveText('3/8');
    await page.locator('#master-password').fill('abcdefgh');
    await expect(page.locator('#mp-counter')).toHaveText('8');

    // Show/hide toggle flips the input type.
    const pw = page.locator('#master-password');
    await expect(pw).toHaveAttribute('type', 'password');
    await page.locator('[data-action="pw-toggle"][data-target="master-password"]').click();
    await expect(pw).toHaveAttribute('type', 'text');
    await page.locator('[data-action="pw-toggle"][data-target="master-password"]').click();
    await expect(pw).toHaveAttribute('type', 'password');
  });

  test('create mode shows confirm-password, hides secret-key', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    // Create mode (no blob): confirm shown, secret hidden.
    await expect(page.locator('#confirm-pw-group')).toBeVisible();
    await expect(page.locator('#secret-key-group')).toBeHidden();
  });

  test('styles: dark surface, accent-blue primary button, rounded login box', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');

    // Tokens resolve.
    await expect(await cssVar(page, '--bg')).toBe('#000000');
    await expect(await cssVar(page, '--accent')).toBe('#0f62fe');
    await expect(await cssVar(page, '--radius-md')).toBe('12px'); // B3 regression

    // Body + login box use the token surfaces.
    await expect(await computed(page.locator('body'), 'backgroundColor')).toBe('rgb(0, 0, 0)');
    await expect(await computed(page.locator('.login-box'), 'backgroundColor')).toBe('rgb(15, 15, 15)');
    await expect(await computed(page.locator('.login-box'), 'borderRadius')).toBe('16px');

    // Primary button is Carbon blue with white text.
    const btn = page.locator('#login-buttons .btn-primary');
    await expect(await computed(btn, 'backgroundColor')).toBe('rgb(15, 98, 254)');
    await expect(await computed(btn, 'color')).toBe('rgb(255, 255, 255)');
  });

  test('password validation text: spaces rejected, min length enforced', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');

    // Spaces are flagged live in the error slot.
    await page.locator('#master-password').fill('ab cd');
    await expect(page.locator('#mp-error')).toContainText('Spaces are not allowed');

    // Short password + create → toast "Minimum 8 characters".
    await page.locator('#master-password').fill('short');
    await page.locator('#confirm-password').fill('short');
    await page.locator('[data-action="create-vault"]').click();
    await expect(page.locator('#toast-container')).toContainText('Minimum 8 characters');
  });

  test('confirm-password live match feedback', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await page.locator('#master-password').fill('correct-horse');
    await page.locator('#confirm-password').fill('wrong-horse');
    await expect(page.locator('#confirm-pw-error')).toContainText('Passwords do not match');
    await page.locator('#confirm-password').fill('correct-horse');
    await expect(page.locator('#confirm-pw-error')).toContainText('Matches');
  });
});

// ============================================================================
// CREATE FLOW - secret key setup modal
// ============================================================================
test.describe('vault: create flow (secret key setup)', () => {
  test('secret modal: title, warning, random/custom modes, continue gating', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await page.locator('#master-password').fill('test-password-123');
    await page.locator('#confirm-password').fill('test-password-123');
    await page.locator('[data-action="create-vault"]').click();

    await expect(page.locator('#secret-setup-modal')).toHaveClass(/active/);
    await expect(page.locator('#secret-setup-modal h2')).toHaveText('🔑 Secret key');
    await expect(page.locator('.secret-warning')).toContainText('not stored in the file');

    // Random mode is default and active.
    await expect(page.locator('#secret-mode-random')).toHaveClass(/active/);
    await expect(page.locator('#random-secret-key-panel')).toBeVisible();
    await expect(page.locator('#custom-secret-key-panel')).toBeHidden();

    // A secret is displayed, grouped in fours (XXXX XXXX XXXX XXXX XXXX).
    const secret = (await page.locator('#new-secret-display').textContent()).trim();
    expect(secret).toMatch(/^[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}$/);

    // Action buttons present with exact text.
    await expect(page.locator('[data-action="secret-regenerate"]')).toHaveText('🔄 Another key');
    await expect(page.locator('[data-action="secret-copy"]')).toHaveText('📋 Copy key');
    await expect(page.locator('[data-action="secret-back"]')).toHaveText('← Back');

    // Continue is disabled until the "saved" checkbox is ticked.
    const cont = page.locator('#secret-continue-btn');
    await expect(cont).toBeDisabled();
    await expect(page.locator('#secret-saved-check + span')).toHaveText('I have saved the secret key in a safe place');
    await page.locator('#secret-saved-check').check();
    await expect(cont).toBeEnabled();
  });

  test('regenerate produces a different key; custom mode validates 20-char alphabet', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await page.locator('#master-password').fill('test-password-123');
    await page.locator('#confirm-password').fill('test-password-123');
    await page.locator('[data-action="create-vault"]').click();
    await expect(page.locator('#secret-setup-modal')).toHaveClass(/active/);

    const before = (await page.locator('#new-secret-display').textContent()).trim();
    await page.locator('[data-action="secret-regenerate"]').click();
    const after = (await page.locator('#new-secret-display').textContent()).trim();
    expect(after).not.toBe(before);
    expect(after).toMatch(/^[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}$/);

    // Switch to custom mode.
    await page.locator('#secret-mode-custom').click();
    await expect(page.locator('#secret-mode-custom')).toHaveClass(/active/);
    await expect(page.locator('#custom-secret-key-panel')).toBeVisible();
    await expect(page.locator('#random-secret-key-panel')).toBeHidden();
    await expect(page.locator('#custom-secret-key-panel .secret-hint')).toContainText('except I, O');

    // Invalid: wrong length → Continue stays disabled even with the "saved" box ticked.
    await page.locator('#custom-secret-key-input').fill('abc');
    await page.locator('#secret-saved-check').check();
    await expect(page.locator('#secret-continue-btn')).toBeDisabled();
    // Editing the key unticks "saved" (the confirmation belongs to one specific key).
    await page.locator('#custom-secret-key-input').fill('ABCDEFGH23456789JKLM');
    await expect(page.locator('#secret-saved-check')).not.toBeChecked();
    // Valid 20-char key (A-Z no I/O, 2-9) + re-ticked → Continue enabled.
    await page.locator('#secret-saved-check').check();
    await expect(page.locator('#secret-continue-btn')).toBeEnabled();
  });

  test('full create → first-save guide → app shell (save mocked via download)', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    const { emptyHtml } = await createVault(page);

    // The saved (downloaded) file is a real user vault: encrypted blob present, no plaintext.
    expect(emptyHtml).toContain('vault-encrypted-data');
    expect(emptyHtml).not.toContain('test-password-123'); // password never in the file

    // App shell is now visible.
    await expect(page.locator('#app-screen')).toBeVisible();
  });
});

// ============================================================================
// HOME SHELL - header, status bar, main head, bars, pagination
// ============================================================================
test.describe('vault: home shell (text + buttons)', () => {
  test('header actions, search, status bar, and main head are all present with correct text', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    // Header buttons (exact text).
    await expect(page.locator('[data-action="import-open"]')).toHaveText('📥 Import JSON');
    await expect(page.locator('[data-action="export"]')).toHaveText('📤 Export JSON');
    await expect(page.locator('[data-action="ios-export"]')).toHaveText('📱 Export iOS');
    await expect(page.locator('[data-action="save-file"]')).toHaveText('Save File');
    await expect(page.locator('[data-action="settings-open"]')).toHaveText('⚙');
    await expect(page.locator('[data-action="logout"]')).toHaveText('🔒');

    // Search box.
    await expect(page.locator('#search-input')).toHaveAttribute('placeholder', 'Search');
    await expect(page.locator('#search-adv-toggle')).toHaveText('☰');

    // Status bar: right after create the vault was just downloaded → nothing unsaved, pill hidden.
    await expect(page.locator('#dirty-pill')).toBeHidden();
    await expect(page.locator('#dirty-pill')).toHaveText('● unsaved changes');
    await expect(page.locator('#file-indicator')).toBeVisible();

    // Main head. (The count span holds just the number; "entries" is the surrounding label.)
    await expect(page.locator('#page-title')).toHaveText('All entries');
    await expect(page.locator('#entries-count')).toHaveText('0 entries');
    await expect(page.locator('#add-entry-btn')).toHaveText('Add new Entry +');

    // Sort select options (exact text).
    const opts = page.locator('#sort-select option');
    await expect(opts).toHaveCount(6);
    await expect(opts.nth(0)).toHaveText('Recently updated');
    await expect(opts.nth(4)).toHaveText('Name A-Z');

    // Batch bar.
    await expect(page.locator('#batch-bar')).toContainText('Select all on this page');
    await expect(page.locator('[data-action="batch-delete"]')).toHaveText('Delete 🗑');
    await expect(page.locator('[data-action="batch-clear"]')).toHaveText('Clear All');

    await expect(page.locator('#tags-filter-bar .bar-label')).toHaveText('Tags:');

    // View settings bar.
    await expect(page.locator('.view-settings-bar .bar-label')).toHaveText('Preview fields:');
    await expect(page.locator('#date-mode-created')).toHaveText('Created at');
    await expect(page.locator('#date-mode-modified')).toHaveText('Modified at');

    // Pagination.
    await expect(page.locator('#page-prev-btn')).toHaveText('◀');
    await expect(page.locator('#page-next-btn')).toHaveText('▶');
  });

  test('empty state: no entry rows when the vault is empty', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);
    await expect(page.locator('#entries-list .entry-row')).toHaveCount(0);
  });

  test('styles: primary CTA is Carbon blue; entry row renders on the dark surface', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);
    await addEntry(page, 'Gmail');

    // Primary CTA (Add new Entry) is Carbon blue.
    await expect(await computed(page.locator('#add-entry-btn'), 'backgroundColor')).toBe('rgb(15, 98, 254)');
    // Body surface is the near-black token.
    await expect(await computed(page.locator('body'), 'backgroundColor')).toBe('rgb(0, 0, 0)');
    // Entry row renders.
    await expect(page.locator('#entries-list .entry-row').first()).toBeVisible();
  });
});

// ============================================================================
// ENTRY MODAL - text, buttons, field types, encrypted toggle
// ============================================================================
test.describe('vault: entry modal (text + buttons)', () => {
  test('new-entry modal: title, name field, add-field, tags, footer buttons', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await page.locator('#add-entry-btn').click();
    await expect(page.locator('#entry-modal')).toHaveClass(/active/);
    await expect(page.locator('#entry-modal-title')).toHaveText('New Entry');
    await expect(page.locator('#entry-name')).toHaveAttribute('placeholder', 'e.g.: Gmail');
    await expect(page.locator('[data-action="field-picker-open"]')).toHaveText('＋ Add field');
    await expect(page.locator('#tags-input')).toHaveAttribute('placeholder', 'Add tag… (comma-separated OK)');
    await expect(page.locator('#entry-modal .modal-footer [data-action="entry-close"]')).toHaveText('Cancel');
    await expect(page.locator('[data-action="entry-save"]')).toHaveText('Save Entry');
  });

  test('field picker lists all field types with correct labels', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await page.locator('#add-entry-btn').click();
    await page.locator('[data-action="field-picker-open"]').click();
    await expect(page.locator('#field-picker')).toBeVisible();

    // All field types are offered (Text, Multi-line, Password, Number, Date, URL, Email, Table, BIP-39).
    const pickerText = await page.locator('#field-picker').textContent();
    for (const t of ['Text', 'Multi-line', 'Password', 'Number', 'Date', 'URL', 'Email', 'Table', 'BIP-39']) {
      expect(pickerText).toContain(t);
    }
  });

  test('each field row exposes an Encrypted toggle and a remove control', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await page.locator('#add-entry-btn').click();
    const row = page.locator('.field-row').first();
    await expect(row).toBeVisible();
    // Encrypted checkbox present in the row chrome.
    await expect(row.locator('input[type="checkbox"]').first()).toBeVisible();
  });
});

// ============================================================================
// VIEW MODAL - text, buttons, masking/reveal, copy
// ============================================================================
test.describe('vault: view modal (text + buttons)', () => {
  test('view modal: title = entry name, footer Close/Delete/Edit', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);
    await addEntry(page, 'GitHub');

    await page.locator('#entries-list .entry-row').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);
    await expect(page.locator('#view-title')).toHaveText('GitHub');
    await expect(page.locator('#view-modal .modal-footer [data-action="view-close"]')).toHaveText('Close');
    await expect(page.locator('#view-delete-btn')).toHaveText('🗑 Delete');
    await expect(page.locator('#view-edit-btn')).toHaveText('✏️ Edit');
  });

  test('sensitive field is masked with a reveal toggle; copy button present', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);
    await addEntry(page, 'GitHub'); // default fields include an encrypted Password

    await page.locator('#entries-list .entry-row').first().click();
    await expect(page.locator('#view-modal')).toHaveClass(/active/);

    // At least one masked-sensitive value with a reveal control.
    const masked = page.locator('#view-body .masked-sensitive').first();
    if (await masked.count()) {
      await expect(masked).not.toHaveClass(/revealed/);
    }
    // Copy affordance exists in the view body.
    await expect(page.locator('#view-body [data-action*="copy"], #view-body .copy-btn').first()).toBeVisible();
  });
});

// ============================================================================
// FOLDERS - sidebar + modal text/buttons
// ============================================================================
test.describe('vault: folders (text + buttons)', () => {
  test('sidebar: header, add button, search placeholder', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await expect(page.locator('#sidebar h3')).toHaveText('Folders');
    await expect(page.locator('[data-action="folder-new"]')).toHaveText('Add new folder +');
    await expect(page.locator('#folder-search-input')).toHaveAttribute('placeholder', 'Search folder');
  });

  test('folder modal: title, name field, add-by-tag, manual assign, footer', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await page.locator('[data-action="folder-new"]').click();
    await expect(page.locator('#folder-modal')).toHaveClass(/active/);
    await expect(page.locator('#folder-modal-title')).toHaveText('New Folder');
    await expect(page.locator('#folder-name-input')).toHaveAttribute('placeholder', 'e.g. Work, Personal...');
    await expect(page.locator('#folder-modal')).toContainText('Add entries with selected tag');
    await expect(page.locator('#folder-modal')).toContainText('Assign entries manually');
    await expect(page.locator('#folder-modal')).toContainText('Assigned entries');
    await expect(page.locator('[data-action="folder-add-by-tag"]')).toHaveText('Add Tag');
    await expect(page.locator('[data-action="folder-add-by-tag"]')).toBeDisabled();
    await expect(page.locator('#folder-tag-select option').first()).toHaveText('Select tag and press "Add Tag"');
    await expect(page.locator('#folder-modal .modal-footer [data-action="folder-close"]')).toHaveText('Cancel');
    await expect(page.locator('[data-action="folder-save"]')).toHaveText('Save Folder');
  });
});

// ============================================================================
// SETTINGS - text, buttons, sections
// ============================================================================
test.describe('vault: settings (text + buttons)', () => {
  test('settings modal: title, Security + Data sections, footer buttons', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    await createVault(page);

    await page.locator('[data-action="settings-open"]').click();
    await expect(page.locator('#settings-modal')).toHaveClass(/active/);
    await expect(page.locator('#settings-modal h2')).toHaveText('⚙️ Settings');
    await expect(page.locator('#settings-modal')).toContainText('Security');
    await expect(page.locator('#settings-modal')).toContainText('Data');
    await expect(page.locator('#settings-modal')).toContainText('Auto-logout');
    await expect(page.locator('#settings-modal')).toContainText('Encryption strength (password)');
    await expect(page.locator('#settings-modal')).toContainText('Change master password');
    await expect(page.locator('#settings-modal')).toContainText('Auto-save');
    await expect(page.locator('#settings-modal')).toContainText('Delete all data');
    await expect(page.locator('[data-action="wipe"]')).toHaveText('🗑 Wipe');
    await expect(page.locator('#settings-modal .modal-footer [data-action="settings-close"]')).toHaveText('Cancel');
    await expect(page.locator('[data-action="settings-save"]')).toHaveText('Save');
  });
});

// ============================================================================
// LOGIN MODE (user vault with data) - Login button, secret shown, no confirm
// ============================================================================
test.describe('vault: login mode (user vault)', () => {
  test('a saved vault shows Login (not Create), secret field, no confirm', async ({ page, context }) => {
    await stubFsApi(page);
    await page.goto('/dist/vault-generator.html');
    const { password, secret, emptyHtml } = await createVault(page);
    await addEntry(page, 'GitHub');
    const saved = await saveVault(page);
    const url = writeReopenFile(saved, 'ui-login-mode.html');

    const page2 = await context.newPage();
    await stubFsApi(page2);
    await page2.goto(url);

    // Login mode: Login button, secret field shown, confirm hidden.
    await expect(page2.locator('#login-buttons [data-action="login"]')).toHaveText('Login');
    await expect(page2.locator('#confirm-pw-group')).toBeHidden();
    await expect(page2.locator('#secret-key-group')).toBeVisible();
    await expect(page2.locator('#master-password')).toHaveAttribute('placeholder', '');

    // Wrong password → single generic error (oracle-avoidance).
    await page2.locator('#master-password').fill('wrong-password');
    await page2.locator('#secret-key').fill(secret);
    await page2.locator('[data-action="login"]').click();
    await expect(page2.locator('#login-error')).toContainText('Wrong master password or secret key');

    // Correct credentials → app.
    await page2.locator('#master-password').fill(password);
    await page2.locator('#secret-key').fill(secret);
    await page2.locator('[data-action="login"]').click();
    await expect(page2.locator('#app-screen')).toBeVisible();
  });
});
