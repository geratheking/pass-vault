// Pins the fixes from QA_REPORT.md (2026-11-21 manual QA pass): S1 #1–4, S2 #6–8, #10–11, #14–15,
// #17, #19. Numbers refer to the report.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, addEntry, importFixture, fixtureEntry } from './helpers.js';

const toasts = (page) => page.locator('#toast-container');

test('#1 secret key: any key change unticks "I have saved the key"', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await page.locator('#master-password').fill('qa-password-1');
  await page.locator('#confirm-password').fill('qa-password-1');
  await page.locator('[data-action="create-vault"]').click();
  const check = page.locator('#secret-saved-check');
  const cont = page.locator('#secret-continue-btn');

  await check.check();
  await expect(cont).toBeEnabled();
  await page.locator('[data-action="secret-regenerate"]').click();
  await expect(check).not.toBeChecked();
  await expect(cont).toBeDisabled();

  await page.locator('[data-action="secret-mode"][data-mode="custom"]').click();
  await page.locator('#custom-secret-key-input').fill('AAAABBBBCCCCDDDDEEEE');
  await check.check();
  await expect(cont).toBeEnabled();
  await page.locator('#custom-secret-key-input').fill('AAAABBBBCCCCDDDDEEEF'); // edited key
  await expect(check).not.toBeChecked();
  await check.check();
  await page.locator('[data-action="secret-mode"][data-mode="random"]').click(); // mode switch
  await expect(check).not.toBeChecked();
  await expect(cont).toBeDisabled();
});

test('#3 "Select all" selects only the rows on the current page', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  // dev build: plain-JSON fixture import, 7 entries; page size 5 → page 2 has 2 rows.
  const entries = Array.from({ length: 7 }, (_, i) =>
    fixtureEntry(`sel${i}`, `Sel ${i}`, { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }));
  await importFixture(page, { entries });
  await expect(page.locator('#entries-count')).toHaveText('7 entries');
  await page.locator('[data-change="page-size"]').selectOption('5');
  await page.locator('[data-action="page-next"]').click();
  await expect(page.locator('.entry-row')).toHaveCount(2);
  await page.locator('#select-all-check').check();
  await expect(page.locator('#batch-count')).toHaveText('2 selected');
});

test('#4 Esc never closes the entry modal; Cancel with changes asks before discarding', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-name').fill('Draft');

  // Esc on the open field picker closes only the picker.
  await page.locator('[data-action="field-picker-open"]').click();
  await expect(page.locator('#field-picker')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#field-picker')).toBeHidden();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);

  // Repeated Esc on the modal itself does nothing.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await expect(page.locator('#entry-name')).toHaveValue('Draft');

  // Cancel with changes → discard dialog; "Keep editing" keeps the draft.
  await page.locator('#entry-modal .modal-footer [data-action="entry-close"]').click();
  await expect(page.locator('#discard-modal')).toHaveClass(/active/);
  await page.locator('[data-action="discard-keep"]').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await expect(page.locator('#entry-name')).toHaveValue('Draft');

  // Cancel → Discard closes.
  await page.locator('#entry-modal .modal-footer [data-action="entry-close"]').click();
  await page.locator('[data-action="discard-confirm"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // Unchanged draft closes straight away.
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-modal .modal-footer [data-action="entry-close"]').click();
  await expect(page.locator('#discard-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
});

test('#6/#7 empty states: hidden advanced filter → "Nothing found" + clear-all; ☰ shows active', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Visible');

  await page.locator('#search-input').fill('zzz-no-match');
  await expect(page.locator('#entries-list')).toContainText('Nothing found');
  await expect(page.locator('#entries-list [data-action="entry-new"]')).toHaveCount(0);
  await page.locator('#entries-list [data-action="filters-clear-all"]').click();
  await expect(page.locator('#search-input')).toHaveValue('');
  await expect(page.locator('.entry-card')).toHaveCount(1);

  await page.locator('#search-adv-toggle').click();
  await page.locator('#adv-date-from').fill('2099-01-01');
  await page.locator('#adv-date-to').fill('2098-01-01');
  await expect(page.locator('#adv-date-warning')).toBeVisible();
  await page.locator('#search-adv-toggle').click(); // close the panel
  await expect(page.locator('#search-adv-toggle')).toHaveClass(/active/);
  await expect(page.locator('#entries-list')).toContainText('Nothing found');
  await expect(page.locator('#entries-list')).not.toContainText('No entries yet');
  await page.locator('#entries-list [data-action="filters-clear-all"]').click();
  await expect(page.locator('#search-adv-toggle')).not.toHaveClass(/active/);
  await expect(page.locator('.entry-card')).toHaveCount(1);
});

test('#8 Save on an incomplete entry: toast names the field and focuses it', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-name').fill('Incomplete');
  await page.locator('.field-row').nth(0).locator('.field-value-input').fill('login');
  const save = page.locator('[data-action="entry-save"]');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(toasts(page)).toContainText('"Password" needs a value');
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await expect(page.locator('.field-row').nth(1).locator('.field-value-input')).toBeFocused();
});

test('#10/#11 folders: unique, length-capped names; full name as tooltip', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  const mk = async (name) => {
    await page.locator('[data-action="folder-new"]').click();
    await page.locator('#folder-name-input').fill(name);
    await page.locator('[data-action="folder-save"]').click();
  };
  await mk('Banking');
  await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);
  await mk('BANKING'); // case-insensitive duplicate
  await expect(toasts(page)).toContainText('already exists');
  await expect(page.locator('#folder-modal')).toHaveClass(/active/);
  await page.locator('#folder-name-input').fill('x'.repeat(65));
  await page.locator('[data-action="folder-save"]').click();
  await expect(toasts(page)).toContainText('max 64 characters');
  const long = 'A long folder name that will be ellipsized ' + 'y'.repeat(20);
  await page.locator('#folder-name-input').fill(long);
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(2);
  await expect(page.locator('.folder-sidebar-name', { hasText: 'A long folder' })).toHaveAttribute('title', long);
  const w = await page.locator('#batch-move-select').evaluate(el => el.getBoundingClientRect().width);
  expect(w).toBeLessThanOrEqual(200);
});

test('#14/#15 name sort is locale + number aware; dates show dd/mm/yyyy and are searchable as shown', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  const t = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
  const entries = ['zulu', 'Äpfel', '10 item', '2 item', 'beta'].map((n, i) => fixtureEntry(`s${i}`, n, t));
  entries.push(fixtureEntry('d1', 'Dated', { ...t, fields: [
    { id: 'df', type: 'date', label: 'Expires', value: '2026-02-28T09:05', encrypted: false },
  ] }));
  await importFixture(page, { entries });
  await expect(page.locator('#entries-count')).toHaveText('6 entries');
  await page.locator('[data-change="page-size"]').selectOption('-1');
  await page.locator('[data-change="sort"]').selectOption('name:asc');
  const names = await page.locator('.entry-row .name').allTextContents();
  expect(names).toEqual(['2 item', '10 item', 'Äpfel', 'beta', 'Dated', 'zulu']);

  await page.locator('#search-input').fill('28/02/2026 09:05');
  await expect(page.locator('.entry-row .name')).toHaveText(['Dated']);
  await page.locator('#search-input').fill('');
  await page.locator('.entry-row', { hasText: 'Dated' }).click();
  await expect(page.locator('#view-body')).toContainText('28/02/2026 09:05');
  await expect(page.locator('#view-body')).not.toContainText('28/02/2026, 09:05');
});

test('#19 create: suggests my-vault.html and shows no "unsaved changes" after the first download', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await page.locator('#master-password').fill('qa-password-1');
  await page.locator('#confirm-password').fill('qa-password-1');
  await page.locator('[data-action="create-vault"]').click();
  await page.locator('#secret-saved-check').check();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#secret-continue-btn').click()]);
  expect(dl.suggestedFilename()).toBe('my-vault.html');
  await page.locator('#first-save-modal [data-action="first-save-close"]').first().click();
  await expect(page.locator('#dirty-pill')).toBeHidden();
  // A later save in the same tab keeps the vault's name.
  await addEntry(page, 'One');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="save-file"]').first().click()]);
  expect(dl2.suggestedFilename()).toBe('my-vault.html');
});

// ---- QA round 2 (2026-11-22): #12, #13, #16, #22/#33, #25, #28 ----

test('#12 login screen after lock shows the unlock hint, not the create steps', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await expect(page.locator('#login-hint')).toContainText('Follow 3 easy steps');
  await createVault(page);
  await page.locator('[data-action="logout"]').click();
  await expect(page.locator('#login-hint')).toHaveText('Enter your master password and secret key to unlock this vault.');
});

test('#13 import always adds everything as new items; repeated imports get (1)/(2) names', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Gmail');
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('Work');
  await page.locator('#folder-assign-search').fill('Gmail');
  await page.locator('[data-action="folder-assign-add"]').first().click();
  await page.locator('[data-action="folder-save"]').click();

  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="export"]').first().click()]);
  const file = path.join(process.cwd(), 'test-results', 'qa-import-backup.json');
  fs.writeFileSync(file, fs.readFileSync(await dl.path(), 'utf8'));

  for (let i = 0; i < 2; i++) {
    await page.setInputFiles('#import-file', file);
    await expect(page.locator('#import-modal')).toHaveClass(/active/);
    await page.locator('[data-action="import-merge"]').click();
    await expect(toasts(page)).toContainText('Imported 1 entry and 1 folder');
  }
  await page.locator('[data-change="page-size"]').selectOption('-1');
  await expect(page.locator('.entry-row .name')).toHaveCount(3);
  const names = (await page.locator('.entry-row .name').allTextContents()).sort();
  expect(names).toEqual(['Gmail', 'Gmail (1)', 'Gmail (2)']);
  const folders = (await page.locator('.folder-sidebar-item').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).sort();
  expect(folders).toEqual(['Work (1) 1', 'Work (2) 1', 'Work 1']);

  // A JSON file that isn't a backup gets a clear message.
  const bogus = path.join(process.cwd(), 'test-results', 'qa-not-backup.json');
  fs.writeFileSync(bogus, '{"hello":"world"}');
  await page.setInputFiles('#import-file', bogus);
  await expect(toasts(page)).toContainText("isn't a vault backup");
});

test('#16 MP-confirm secret key: masked, live-formatted, Enter submits', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'ToDelete');
  await page.locator('.entry-row [data-action="delete"]').first().click();
  const sec = page.locator('#mp-secret-input');
  await expect(sec).toHaveAttribute('type', 'password');
  await page.locator('#mp-input').fill(password);
  await sec.pressSequentially(secret.replace(/ /g, '').toLowerCase());
  await expect(sec).toHaveValue(secret); // formatted XXXX XXXX … like the login field
  await sec.press('Enter');
  await expect(page.locator('#mp-modal')).not.toHaveClass(/active/);
  await expect(page.locator('.entry-card')).toHaveCount(0);
});

test('#22/#33 counters and pagination use singular/plural', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await expect(page.locator('#entries-count')).toHaveText('0 entries');
  await addEntry(page, 'Solo');
  await expect(page.locator('#entries-count')).toHaveText('1 entry');
  await page.locator('[data-change="page-size"]').selectOption('-1');
  await expect(page.locator('#pagination-info')).toHaveText('Showing all 1 entry');
});

test('#25 "Include time" with no time blocks saving; 00:00 is a valid time', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('#add-entry-btn').click();
  await page.locator('#entry-name').fill('Timed');
  await page.locator('.field-row').nth(0).locator('.field-value-input').fill('l');
  await page.locator('.field-row').nth(1).locator('.field-value-input').fill('p');
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Date' }).click();
  const wrap = page.locator('.date-field-wrap').last();
  await wrap.locator('input[type=date]').fill('2026-03-01');
  await wrap.locator('.field-time-check input[type=checkbox]').check();
  const save = page.locator('[data-action="entry-save"]');
  await expect(save).toHaveClass(/is-incomplete/);
  await save.click();
  await expect(toasts(page)).toContainText('needs a time');
  await expect(wrap.locator('.field-time-input')).toBeFocused();
  await wrap.locator('.field-time-input').fill('0000');
  await expect(wrap.locator('.field-time-input')).toHaveValue('00:00');
  await page.locator('#entry-name').click(); // commit the time (blur)
  await expect(save).not.toHaveClass(/is-incomplete/);
  await save.click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
  await page.locator('.entry-row', { hasText: 'Timed' }).click();
  await expect(page.locator('#view-body')).toContainText('01/03/2026 00:00');
});

test('#28 Tab stays inside the open dialog', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('[data-action="folder-new"]').click();
  await expect(page.locator('#folder-modal .modal')).toHaveAttribute('aria-modal', 'true');
  await page.locator('#folder-modal [data-action="folder-save"]').focus();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('#folder-modal'))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => !!document.activeElement.closest('#folder-modal'))).toBe(true);
});

test('#30 a hidden sensitive value is not in the page until revealed', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Secretive', 'visible-login'); // the default Password field gets "value-1"
  await page.locator('.entry-row', { hasText: 'Secretive' }).click();
  const body = page.locator('#view-body');
  await expect(body).toContainText('visible-login');
  expect(await body.innerHTML()).not.toContain('value-1');
  const field = body.locator('.view-field').filter({ has: page.locator('.masked-sensitive') });
  await field.locator('.reveal-btn').click();
  await expect(field.locator('.masked-sensitive')).toHaveText('value-1');
  await field.locator('.reveal-btn').click();
  expect(await body.innerHTML()).not.toContain('value-1');
});

test('#5 a 255-char name without spaces keeps the view panel and edit dialog on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  const longName = 'L'.repeat(255);
  await addEntry(page, longName);
  const inViewport = async (sel) => page.locator(sel).evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.width > 0;
  });

  await page.locator('.entry-row').first().click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  // The panel slides in from the right - poll until it has settled.
  await expect.poll(() => inViewport('#view-modal .modal-header [data-action="view-close"]')).toBe(true);
  await expect.poll(() => inViewport('#view-modal .modal')).toBe(true);
  await expect(page.locator('#view-title')).toHaveAttribute('title', longName);
  await page.locator('#view-modal [data-action="view-close"]').first().click();

  await page.locator('.entry-row [data-action="edit"]').first().click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await expect.poll(() => inViewport('#entry-modal .modal-header [data-action="entry-close"]')).toBe(true);
  await expect.poll(() => inViewport('#entry-modal .modal')).toBe(true);
});
