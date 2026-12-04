// Regression tests for the data-safety fixes. Test names carry the audit IDs.
import { test, expect } from '@playwright/test';
import { stubFsApi, installFakeFs, createVault, createLinkedVault, addEntry, saveVault, writeReopenFile } from './helpers.js';

const W24 = ('abandon ability able about above absent absorb abstract absurd abuse access accident '
  + 'account accuse achieve acid acoustic acquire across act action actor actress actual').split(' ');
const W12 = ('legal winner thank year wave sausage worth useful legal winner thank yellow').split(' ');

// A paste exactly as the browser delivers it to the app's paste handlers.
async function paste(locator, text) {
  await locator.focus();
  await locator.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

async function openNewEntry(page, name) {
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill(name);
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('login-value');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('password-value');
}

async function addField(page, label) {
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: label }).click();
}

async function saveEntry(page) {
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
}

// { label: shown value } of an entry's view panel, masked values revealed.
async function viewValues(page, name) {
  await page.locator('.entry-card', { hasText: name }).first().click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  const reveal = page.locator('#view-body .reveal-btn');
  for (let i = 0; i < await reveal.count(); i++) await reveal.nth(i).click();
  const out = {};
  const rows = page.locator('#view-body .view-field');
  for (let i = 0; i < await rows.count(); i++) {
    out[(await rows.nth(i).locator('.view-label').textContent()).trim()] =
      (await rows.nth(i).locator('.view-value span').first().textContent()).trim();
  }
  await page.locator('#view-modal [data-action="view-close"]').first().click();
  return out;
}

// Navigate away; true when the browser asked "Leave site?" (the dialog is dismissed, so the
// page stays). A page that doesn't ask has navigated away afterwards.
async function leaveWarns(page) {
  let warned = false;
  const onDialog = async (d) => { if (d.type() === 'beforeunload') warned = true; await d.dismiss().catch(() => {}); };
  page.on('dialog', onDialog);
  page.goto('about:blank').catch(() => {});
  await page.waitForTimeout(1500);
  page.off('dialog', onDialog);
  return warned;
}

// Create a vault whose first save goes through the (fake) Save dialog, so the file is linked.
// ---- Saving to disk --------------------------------------------------------------------------

test('QA-03 download-only save: closing the tab asks until the download is confirmed', async ({ page }) => {
  await stubFsApi(page); // Firefox / Safari path
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await expect(page.locator('#download-confirm-btn')).toBeHidden(); // the empty first save needs no confirmation
  await addEntry(page, 'Kept');

  // The browser drops the download (blocked / cancelled) - the page cannot tell.
  await page.evaluate(() => { HTMLAnchorElement.prototype.click = function () {}; });
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#dirty-pill')).toBeHidden();
  await expect(page.locator('#download-confirm-btn')).toBeVisible();
  expect(await leaveWarns(page)).toBe(true);

  // The user checked the file and confirms: closing no longer asks.
  await page.locator('#download-confirm-btn').click();
  await expect(page.locator('#download-confirm-btn')).toBeHidden();
  expect(await leaveWarns(page)).toBe(false);
});

test('QA-04 Save File keeps the vault\'s real file name (spaces, non-ASCII)', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  const html = await saveVault(page);

  for (const name of ['My Vault.html', 'Мій сейф.html']) {
    const p = await context.newPage();
    await stubFsApi(p);
    await p.goto(writeReopenFile(html, name));
    await p.locator('#master-password').fill(password);
    await p.locator('#secret-key').fill(secret);
    await p.locator('[data-action="login"]').click();
    await addEntry(p, 'Change');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-action="save-file"]').click()]);
    expect(dl.suggestedFilename()).toBe(name);
    await p.close();
  }
});

test('QA-05 a failed auto-save is reported and stays flagged until a save works', async ({ context, page }) => {
  await installFakeFs(context, new Map());
  await page.clock.install();
  await page.goto('/dist/vault-generator.html');
  await createLinkedVault(page);
  await page.locator('[data-action="settings-open"]').click();
  await page.locator('#setting-autosave').selectOption('60');
  await page.locator('[data-action="settings-save"]').click();
  await addEntry(page, 'Gamma');

  // Permission revoked / file moved / USB stick pulled / disk full.
  await page.evaluate(() => { window.__fsFail = 'NotAllowedError'; });
  await page.clock.fastForward(61_000);
  await expect(page.locator('.toast.error', { hasText: 'Auto-save failed' })).toBeVisible();
  await expect(page.locator('#file-indicator')).toHaveText('⚠ auto-save failed');
  await expect(page.locator('#dirty-pill')).toBeVisible();

  await page.evaluate(() => { window.__fsFail = null; });
  await page.locator('[data-action="save-file"]').click();
  await expect(page.locator('#file-indicator')).toHaveText('🔗 my-vault.html');
  await expect(page.locator('#dirty-pill')).toBeHidden();
});

test('closing the tab while a save is still running, or with a typed entry draft, asks first', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page); // clean: first save of an empty vault

  // An unsaved draft in the entry dialog.
  await openNewEntry(page, 'Half typed');
  expect(await leaveWarns(page)).toBe(true);

  // Save Entry clicked, the write still running (slowed): nothing is "dirty" yet, but it's busy.
  await page.evaluate(() => {
    const subtle = crypto.subtle;
    const orig = subtle.encrypt.bind(subtle);
    subtle.encrypt = (...a) => new Promise((res, rej) => setTimeout(() => orig(...a).then(res, rej), 2500));
  });
  await page.locator('[data-action="entry-save"]').click();
  expect(await leaveWarns(page)).toBe(true);
});

// ---- BIP-39 ----------------------------------------------------------------------------------

test('QA-07 BIP-39: a 24-word phrase pasted into the default 12-word field keeps all 24 words', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Wallet24');
  await addField(page, 'BIP-39');
  await paste(page.locator('.bip39-word-input').first(), W24.join(' '));
  await expect(page.locator('.bip39-controls select')).toHaveValue('24');
  await expect(page.locator('.bip39-status')).toHaveText('24/24');
  await saveEntry(page);
  expect((await viewValues(page, 'Wallet24'))['BIP-39 phrase']).toBe(W24.join(' '));
});

test('QA-08 BIP-39: a paste that does not fit is refused with a message - no word is cut', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Wallet25');
  await addField(page, 'BIP-39');
  const status = page.locator('.bip39-status');
  const inputs = page.locator('.bip39-word-input');

  // 25 words (Monero / Algorand style) do not fit any BIP-39 size.
  await paste(inputs.first(), [...W24, 'zoo'].join(' '));
  await expect(page.locator('.toast.error', { hasText: 'Nothing was pasted' })).toBeVisible();
  await expect(status).toHaveText('0/12');

  // A full 24-word phrase pasted into word 3 does not fit either.
  await page.locator('.bip39-controls select').selectOption('24');
  await paste(inputs.nth(2), W24.join(' '));
  await expect(status).toHaveText('0/24');
});

test('QA-09 BIP-39: shrinking the word count over filled words asks first; Cancel / Esc keep them', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Wallet');
  await addField(page, 'BIP-39');
  const sel = page.locator('.bip39-controls select');
  const status = page.locator('.bip39-status');
  await paste(page.locator('.bip39-word-input').first(), W24.join(' '));
  await expect(status).toHaveText('24/24');

  // A stray keystroke on the focused selector ("1" jumps to 12).
  await sel.focus();
  await page.keyboard.press('1');
  await expect(page.locator('#confirm-modal')).toHaveClass(/active/);
  await expect(page.locator('#confirm-message')).toContainText('removes 12 filled words');
  await page.locator('#confirm-cancel-btn').click();
  await expect(sel).toHaveValue('24');
  await expect(status).toHaveText('24/24');

  await sel.selectOption('18');
  await expect(page.locator('#confirm-modal')).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#entry-modal')).toHaveClass(/active/); // Esc never closes the entry dialog
  await expect(sel).toHaveValue('24');
  await expect(status).toHaveText('24/24');

  // Confirming removes them on purpose.
  await sel.selectOption('12');
  await page.locator('#confirm-ok-btn').click();
  await expect(sel).toHaveValue('12');
  await expect(status).toHaveText('12/12');
});

test('BIP-39: numbered lists paste cleanly; a shorter phrase pasted over a longer one asks first', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Wallet');
  await addField(page, 'BIP-39');
  const sel = page.locator('.bip39-controls select');
  const status = page.locator('.bip39-status');
  const first = page.locator('.bip39-word-input').first();
  const words = () => page.locator('.bip39-word-input').evaluateAll(els => els.map(e => e.value));

  // "1. legal\n2) winner\n3 thank ..." as wallets display it.
  await paste(first, W12.map((w, i) => `${i + 1}${i % 2 ? ')' : '.'} ${w}`).join('\n'));
  await expect(status).toHaveText('12/12');
  expect(await words()).toEqual(W12);

  await paste(first, W24.join(' '));          // longer phrase: grows, nothing to lose
  await expect(sel).toHaveValue('24');
  expect(await words()).toEqual(W24);

  await paste(first, W12.join(' '));          // shorter phrase over a full 24: ask
  await expect(page.locator('#confirm-modal')).toHaveClass(/active/);
  await page.locator('#confirm-cancel-btn').click();
  expect(await words()).toEqual(W24);

  await paste(first, W12.join(' '));
  await page.locator('#confirm-ok-btn').click();
  await expect(sel).toHaveValue('12');
  expect(await words()).toEqual(W12);
});

// ---- Other field types -----------------------------------------------------------------------

test('QA-10 Number field keeps "12.50" / "-40" as typed; letters are flagged and block Save', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Amounts');
  await addField(page, 'Number');
  await addField(page, 'Number');
  const rows = page.locator('.field-row');
  await rows.nth(2).locator('.field-label-input').fill('Balance');
  await rows.nth(3).locator('.field-label-input').fill('Freezer');
  await rows.nth(3).locator('input.field-value-input').fill('-40');

  await rows.nth(2).locator('input.field-value-input').fill('12.5O'); // letter O instead of zero
  await expect(rows.nth(2).locator('input.field-value-input')).toHaveValue('12.5O'); // not rewritten
  await expect(rows.nth(2).locator('.field-length-error')).toHaveText(/Numbers only/);
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/); // blocked

  await rows.nth(2).locator('input.field-value-input').fill('12.50');
  await expect(rows.nth(2).locator('.field-length-error')).toBeHidden();
  await saveEntry(page);
  const v = await viewValues(page, 'Amounts');
  expect({ Balance: v.Balance, Freezer: v.Freezer }).toEqual({ Balance: '12.50', Freezer: '-40' });
});

test('QA-11 Email and URL fields store exactly what was typed (no punycode, no trimming)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'IDN');
  await addField(page, 'Email');
  await addField(page, 'URL');
  const rows = page.locator('.field-row');
  await expect(rows.nth(2).locator('input.field-value-input')).toHaveAttribute('inputmode', 'email');
  await rows.nth(2).locator('input.field-value-input').fill('anna@bücher.de');
  await rows.nth(3).locator('input.field-value-input').fill('  bücher.de/kontakt ');
  await saveEntry(page);
  expect((await viewValues(page, 'IDN')).Email).toBe('anna@bücher.de');

  await page.locator('.entry-card', { hasText: 'IDN' }).locator('[data-action="edit"]').click();
  await expect(page.locator('.field-row').nth(3).locator('input.field-value-input')).toHaveValue('  bücher.de/kontakt ');
});

test('pasting multi-line text into a one-line field warns that the line breaks were not kept', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await openNewEntry(page, 'Key');
  const pw = page.locator('.field-row').nth(1).locator('input.field-value-input');
  await paste(pw, 'secret-from-terminal\n'); // one trailing line break: harmless, no warning
  await expect(page.locator('.toast', { hasText: 'several lines' })).toHaveCount(0);
  await paste(pw, '-----BEGIN KEY-----\nabc\n-----END KEY-----');
  await expect(page.locator('.toast', { hasText: 'several lines' })).toBeVisible();
});

// ---- Batch delete, lock, folders, password change --------------------------------------------

test('QA-14 batch delete removes only listed selections; the confirmation names them', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'KeepMe Alpha');
  await addEntry(page, 'DeleteMe Beta');
  await page.locator('.entry-card', { hasText: 'KeepMe Alpha' }).locator('.row-select').check();
  await expect(page.locator('#batch-count')).toHaveText('1 selected');

  await page.locator('#search-input').fill('Beta'); // hides Alpha → its selection is dropped
  await expect(page.locator('#batch-count')).toHaveText('0 selected');
  await page.locator('.entry-card', { hasText: 'DeleteMe Beta' }).locator('.row-select').check();
  await page.locator('[data-action="batch-delete"]').click();
  await expect(page.locator('#mp-message')).toHaveText('Delete 1 selected entry: “DeleteMe Beta”?');
  await page.locator('#mp-input').fill(password);
  await page.locator('#mp-secret-input').fill(secret);
  await page.locator('#mp-confirm-btn').click();
  await expect(page.locator('#mp-modal')).not.toHaveClass(/active/);

  await page.locator('#search-input').fill('');
  await expect(page.locator('#entries-list')).toContainText('KeepMe Alpha');
  await expect(page.locator('#entries-list')).not.toContainText('DeleteMe Beta');
});

test('QA-16 locking while a save runs: the save lands and nothing decrypted stays in the page', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'VisibleBeforeLock');
  await page.evaluate(() => {
    const subtle = crypto.subtle;
    const orig = subtle.encrypt.bind(subtle);
    subtle.encrypt = (...a) => new Promise((res, rej) => setTimeout(() => orig(...a).then(res, rej), 1000));
  });
  await openNewEntry(page, 'TopSecretEntry');
  await page.locator('[data-action="entry-save"]').click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('vault-session-expired'))); // auto-lock

  await expect(page.locator('#login-screen')).toBeVisible();
  await page.waitForTimeout(500);
  const dom = await page.evaluate(() => document.body.innerHTML); // app screen, dialogs, titles
  expect(dom).not.toContain('TopSecretEntry');
  expect(dom).not.toContain('VisibleBeforeLock');

  await page.locator('#master-password').fill(password);
  await page.locator('#secret-key').fill(secret);
  await page.locator('[data-action="login"]').click();
  await expect(page.locator('#entries-list')).toContainText('TopSecretEntry'); // the save was not lost
});

test('a new entry added while a folder is open lands in that folder', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('Work');
  await page.locator('[data-action="folder-save"]').click();
  const folder = page.locator('.folder-sidebar-item', { hasText: 'Work' });
  await folder.click();

  await openNewEntry(page, 'Jira');
  await expect(page.locator('#entry-folder-note')).toHaveText('📁 Will be added to the folder “Work”');
  await saveEntry(page);
  await expect(page.locator('.toast', { hasText: 'Entry created in “Work”' })).toBeVisible();
  await expect(folder.locator('.folder-sidebar-count')).toHaveText('1');
  await expect(page.locator('#entries-list')).toContainText('Jira');

  // Editing doesn't show the note; outside a folder, new entries stay unfiled.
  await page.locator('.entry-card', { hasText: 'Jira' }).locator('[data-action="edit"]').click();
  await expect(page.locator('#entry-folder-note')).toBeHidden();
  await page.locator('[data-action="entry-close"]').first().click();
  await page.locator('[data-action="folder-clear"]').click();
  await openNewEntry(page, 'Netflix');
  await expect(page.locator('#entry-folder-note')).toBeHidden();
  await saveEntry(page);
  await expect(folder.locator('.folder-sidebar-count')).toHaveText('1');
});

test('the change-password dialog says older backups keep the old password', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await page.locator('[data-action="settings-open"]').click();
  await page.locator('[data-action="change-mp-open"]').click();
  await expect(page.locator('#change-mp-backup-note')).toBeVisible();
  await expect(page.locator('#change-mp-backup-note')).toContainText('made before this change');
});
