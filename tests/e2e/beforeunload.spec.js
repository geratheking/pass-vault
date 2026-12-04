import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, saveVault, addEntry } from './helpers.js';

// Item 5: with unsaved changes, closing the tab must raise the native browser
// "leave site?" confirm (beforeunload). A clean (saved) vault must not.
test.describe('beforeunload dirty guard', () => {
  test('dirty vault: closing the tab shows the native confirm', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);
    await addEntry(page, 'Alpha'); // → STATE.dirty = true

    // Navigating away must trigger the beforeunload dialog.
    const dialogPromise = page.waitForEvent('dialog');
    page.goto('about:blank').catch(() => {}); // navigation may be cancelled by the dismiss
    const dialog = await dialogPromise;
    expect(dialog.type()).toBe('beforeunload');

    // Dismiss → the user stays on the vault (data not lost).
    await dialog.dismiss();
    await expect(page.locator('#app-screen')).toBeVisible();
  });

  test('clean vault: closing the tab does not prompt', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);
    await saveVault(page); // → STATE.dirty = false
    // A download-only save is "clean" once the user confirms the download (the page can't see
    // whether it finished - see data-safety.spec.js QA-03).
    await page.locator('#download-confirm-btn').click();

    // No dialog should appear; the navigation should simply proceed.
    await page.goto('about:blank');
    await expect(page).toHaveURL('about:blank');
  });
});
