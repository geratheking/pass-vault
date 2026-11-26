import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

// Slow the app's Web Crypto calls (KDF + AES-GCM) so one save's read-modify-write cycle takes
// long enough for a second save fired right after to overlap it. The injected delays dominate
// native crypto speed, which keeps the race deterministic in headless CI.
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

// Fill the entry form (name + every default field) without saving.
async function fillEntry(page, name) {
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill(name);
  const rows = page.locator('.field-row');
  for (let i = 0; i < await rows.count(); i++) {
    const input = rows.nth(i).locator('input.field-value-input, textarea.field-value-input').first();
    if (!(await input.count())) continue; // date/table rows are handled by the caller
    await input.fill(`value-${i}`);
  }
}

test('back-to-back saves do not drop entries (saveEntry in-flight guard)', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  // Widen each save's decrypt+encrypt window so the second save is guaranteed to overlap it.
  await slowCrypto(page, 400);

  // Entry A: fire the save and let its write start - do NOT wait for it to land.
  await fillEntry(page, 'RaceA');
  await page.locator('[data-action="entry-save"]').click();

  // While A's write is still in flight (modal stays open until it lands), close it and create a second entry.
  await page.locator('[data-action="entry-close"]').first().click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  await fillEntry(page, 'RaceB');
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // Both entries must survive. Without the queue in saveEntry(), B's read-modify-write interleaves
  // with A's (B reads a blob that lacks A, then writes last) and one of the two is dropped.
  await expect(page.locator('.entry-card')).toHaveCount(2);
  await expect(page.locator('#entries-list')).toContainText('RaceA');
  await expect(page.locator('#entries-list')).toContainText('RaceB');
});
