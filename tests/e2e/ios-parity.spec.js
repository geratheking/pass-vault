// iOS-viewer parity specs - pin the fixes that the shared view-model (D3/D4) delivers to the
// viewer, which the vault-only specs don't cover:
//   • B5 - the view modal now has URL links, table TSV copy, tag copy and multiline copy
//     (previously missing on iOS; the shared renderer adds them).
//   • B4 - advanced-search field scoping is case-insensitive and the field list renders real
//     labels (the shared filter + the {key,label} field list; a regression here renders
//     "[object Object]").
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SVAULT = path.join(process.cwd(), 'test-results', 'ios-test.svault');
const PASSWORD = 'demo-vault-2026';
const SECRET = 'VLTDEM23456789ABCDEF';

test.beforeAll(() => {
  if (!fs.existsSync(SVAULT)) {
    throw new Error('test-results/ios-test.svault not found - run `node tests/make-svault.mjs` first');
  }
});

async function unlockIos(page) {
  await page.goto('/dist/ios-viewer.html');
  await page.setInputFiles('#file-input', SVAULT);
  await expect(page.locator('#unlock-screen')).toHaveClass(/active/);
  await page.locator('#master-password').fill(PASSWORD);
  await page.locator('#secret-key').fill(SECRET);
  await page.locator('[data-action="unlock"]').click();
  await expect(page.locator('#vault-screen')).toHaveClass(/active/);
}

test('ios viewer: view modal has URL links, table copy, tag copy, multiline copy', async ({ page }) => {
  await unlockIos(page);

  // VPS Hosting carries a URL field ("Panel URL"), a table ("Deploy matrix") and tags.
  await page.locator('.entry-card', { hasText: 'VPS Hosting' }).first().click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);

  // URL field renders as a clickable, safe link (not plain text).
  const urlLink = page.locator('#view-body a.view-link').first();
  await expect(urlLink).toBeVisible();
  await expect(urlLink).toHaveAttribute('href', /^https:\/\//);
  await expect(urlLink).toHaveAttribute('rel', /noopener/);

  // Table field renders a real <table> and offers copy (TSV).
  const tableField = page.locator('#view-body .view-field', { hasText: 'Deploy matrix' });
  await expect(tableField.locator('table.view-table')).toBeVisible();
  await expect(tableField.locator('.copy-btn')).toBeVisible();

  // Tags offer copy (comma-separated, paste-ready).
  const tagsField = page.locator('#view-body .view-field', { hasText: /^Tags/ });
  await expect(tagsField.locator('.copy-btn')).toBeVisible();

  await page.locator('[data-action="view-close"]').first().click();
  await expect(page.locator('#view-modal')).not.toHaveClass(/active/);

  // Multiline field offers copy (the old iOS viewer excluded multiline from copy).
  await page.locator('.entry-card', { hasText: 'Slack' }).first().click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  const notesField = page.locator('#view-body .view-field', { hasText: /^Notes/ });
  await expect(notesField.locator('.view-value-multiline')).toBeVisible();
  await expect(notesField.locator('.copy-btn')).toBeVisible();
});

test('ios viewer: advanced-search field list renders real labels, one per field', async ({ page }) => {
  await unlockIos(page);

  await page.locator('#search-adv-toggle').click();
  await expect(page.locator('#advanced-search-panel')).toBeVisible();

  const labels = page.locator('#adv-fields-checks label');
  const count = await labels.count();
  expect(count).toBeGreaterThan(0);

  // Every option shows a real field name - never "[object Object]" (the {key,label} shape).
  for (let i = 0; i < count; i++) {
    const text = (await labels.nth(i).textContent()) || '';
    expect(text).not.toContain('[object Object]');
    expect(text.trim().length).toBeGreaterThan(0);
  }

  // Known seed field labels are present (case-normalized, one option each).
  await expect(labels.filter({ hasText: 'Login' })).toHaveCount(1);
  await expect(labels.filter({ hasText: 'Email' })).toHaveCount(1);
});
