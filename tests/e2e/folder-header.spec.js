import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test.describe('dev build - folder header', () => {
  test('an open folder shows "All entries / folder"; "All entries" goes back', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);

    // Two entries; only Alpha goes into the folder.
    await addEntry(page, 'Alpha');
    await addEntry(page, 'Beta');

    // Create folder "Work" and assign Alpha via the manual search.
    await page.locator('[data-action="folder-new"]').click();
    await expect(page.locator('#folder-modal')).toHaveClass(/active/);
    await page.locator('#folder-name-input').fill('Work');
    await page.locator('#folder-assign-search').fill('alpha');
    await page.locator('#folder-assign-results [data-action="folder-assign-add"]').click();
    await page.locator('[data-action="folder-save"]').click();
    await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);

    // Select the folder from the sidebar → breadcrumb "All entries / 📁 Work", list is filtered.
    await page.locator('.folder-sidebar-item', { hasText: 'Work' }).click();
    await expect(page.locator('#page-title')).toHaveText('All entries/📁 Work');
    const backBtn = page.locator('#page-title .page-title-back');
    await expect(backBtn).toHaveText('All entries');
    await expect(page.locator('.entry-card', { hasText: 'Alpha' })).toHaveCount(1);
    await expect(page.locator('.entry-card', { hasText: 'Beta' })).toHaveCount(0);

    // Click "All entries" → back to the all-entries view.
    await backBtn.click();
    await expect(page.locator('#page-title')).toHaveText('All entries');
    await expect(page.locator('#page-title .page-title-back')).toHaveCount(0);
    await expect(page.locator('.entry-card', { hasText: 'Alpha' })).toHaveCount(1);
    await expect(page.locator('.entry-card', { hasText: 'Beta' })).toHaveCount(1);

    // The sidebar item is no longer marked active.
    await expect(page.locator('.folder-sidebar-item.active')).toHaveCount(0);
  });

  test('entries list has a Folder column; its chip opens the folder', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);
    await addEntry(page, 'Alpha');
    await addEntry(page, 'Beta');

    await page.locator('[data-action="folder-new"]').click();
    await page.locator('#folder-name-input').fill('Work');
    await page.locator('#folder-assign-search').fill('alpha');
    await page.locator('#folder-assign-results [data-action="folder-assign-add"]').click();
    await page.locator('[data-action="folder-save"]').click();

    const heads = page.locator('#entries-head .eh-cell');
    const headTexts = await heads.allTextContents();
    expect(headTexts.indexOf('Folder')).toBe(headTexts.indexOf('Tags') - 1);
    await expect(page.locator('.entry-card', { hasText: 'Alpha' }).locator('.folder-cell')).toHaveText('📁 Work');
    await expect(page.locator('.entry-card', { hasText: 'Beta' }).locator('.folder-cell')).toHaveText('');

    // The chip opens the folder (not the entry), and clicking it again keeps the folder open.
    const chip = page.locator('.entry-card', { hasText: 'Alpha' }).locator('.entry-folder-chip');
    await chip.click();
    await expect(page.locator('#view-modal')).not.toHaveClass(/active/);
    await expect(page.locator('#page-title')).toHaveText('All entries/📁 Work');
    await chip.click();
    await expect(page.locator('#page-title')).toHaveText('All entries/📁 Work');
  });

  test('"Add Tag" stays disabled until a tag is selected', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);
    await addEntry(page, 'Tagged', 'user@example.com', ['work']);
    await addEntry(page, 'Other');

    await page.locator('[data-action="folder-new"]').click();
    const btn = page.locator('[data-action="folder-add-by-tag"]');
    await expect(btn).toBeDisabled();
    await page.locator('#folder-tag-select').selectOption('work');
    await expect(btn).toBeEnabled();
    await btn.click();
    await expect(page.locator('#folder-entries-area')).toContainText('Tagged');
    await expect(page.locator('#folder-entries-area')).not.toContainText('Other');
    await page.locator('#folder-tag-select').selectOption('');
    await expect(btn).toBeDisabled();
  });
});
