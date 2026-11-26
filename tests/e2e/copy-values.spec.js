import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('view sidebar: copy on every value (incl. multiline/table/tags); tags paste-ready', async ({ page, context }) => {
  await stubFsApi(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  // Entry: Login + Password (defaults) + Multi-line + Table + two tags.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('CopyTest');
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('copy-login');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('copy-pass');

  // Multi-line field with a two-line value.
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Multi-line' }).click();
  await page.locator('.field-row').last().locator('textarea.field-value-input').fill('line one\nline two');

  // Table field with header + one data row.
  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: 'Table' }).click();
  const tblRow = page.locator('.field-row').last();
  await tblRow.locator('.tbl-col-input').nth(0).fill('a');
  await tblRow.locator('.tbl-col-input').nth(1).fill('b');
  await tblRow.locator('.tbl-cell-input').nth(0).fill('asd');
  await tblRow.locator('.tbl-cell-input').nth(1).fill('asd2');

  // Tags: comma-separated input applies both at once.
  const tagInput = page.locator('#tags-input');
  await tagInput.fill('work, personal');
  await tagInput.press('Enter');
  await expect(page.locator('#entry-modal #tags-container .tag', { hasText: 'work' })).toBeVisible();
  await expect(page.locator('#entry-modal #tags-container .tag', { hasText: 'personal' })).toBeVisible();

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // View sidebar: copy buttons on all five value fields - NOT on Created / Modified.
  await page.locator('.entry-card', { hasText: 'CopyTest' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  const viewFields = page.locator('#view-body .view-field');
  await expect(viewFields).toHaveCount(7); // Login, Password, Multi-line, Table, Tags, Created, Modified
  await expect(page.locator('#view-body .copy-btn')).toHaveCount(5);

  const fieldCopy = (label) => page.locator('#view-body .view-field', { hasText: label }).locator('.copy-btn').first();
  // The Windows clipboard normalizes \n to \r\n - normalize back for stable assertions.
  const clip = () => page.evaluate(() => navigator.clipboard.readText()).then(s => s.replace(/\r\n/g, '\n'));

  // Table copy → TSV (header row + data row, tab-separated).
  await fieldCopy('Table').click();
  await expect.poll(clip).toBe('a\tb\nasd\tasd2');

  // Multi-line copy keeps its newlines.
  await fieldCopy('Multi-line').click();
  await expect.poll(clip).toBe('line one\nline two');

  // Tags copy → comma-separated, paste-ready for another entity's tag input.
  await fieldCopy('Tags').click();
  await expect.poll(clip).toBe('work, personal');

  // Paste flow: clipboard ("work, personal") + Enter in a new entry applies both tags.
  await page.locator('#view-modal .modal-header [data-action="view-close"]').click();
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('CopyTarget');
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('target-login');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('target-pass');

  const newTagInput = page.locator('#tags-input');
  await newTagInput.fill(await clip());
  await newTagInput.press('Enter');
  await expect(page.locator('#entry-modal #tags-container .tag', { hasText: 'work' })).toBeVisible();
  await expect(page.locator('#entry-modal #tags-container .tag', { hasText: 'personal' })).toBeVisible();
});
