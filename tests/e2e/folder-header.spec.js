import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

// Runs against the DEV build (/dist/dev.html) because FEATURE_FOLDERS is off in prod.
test.describe('dev build - folder header', () => {
  test('clicking the folder-name header returns to the all-entries view', async ({ page }) => {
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

    // Select the folder from the sidebar → title shows the folder name, list is filtered.
    await page.locator('.folder-sidebar-item', { hasText: 'Work' }).click();
    const titleBtn = page.locator('#page-title .page-title-folder');
    await expect(titleBtn).toBeVisible();
    await expect(titleBtn).toContainText('Work');
    await expect(page.locator('.entry-card', { hasText: 'Alpha' })).toHaveCount(1);
    await expect(page.locator('.entry-card', { hasText: 'Beta' })).toHaveCount(0);

    // Click the header → back to the all-entries view (same as clicking the folder in the sidebar).
    await titleBtn.click();
    await expect(page.locator('#page-title')).toHaveText('All entries');
    await expect(page.locator('#page-title .page-title-folder')).toHaveCount(0);
    await expect(page.locator('.entry-card', { hasText: 'Alpha' })).toHaveCount(1);
    await expect(page.locator('.entry-card', { hasText: 'Beta' })).toHaveCount(1);

    // The sidebar item is no longer marked active.
    await expect(page.locator('.folder-sidebar-item.active')).toHaveCount(0);
  });
});
