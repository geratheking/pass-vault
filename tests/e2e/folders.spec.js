import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, saveVault, addEntry, writeReopenFile } from './helpers.js';

// These specs run against the DEV build (/dist/dev.html) because FEATURE_FOLDERS is off in prod.
// Without --seed the dev build has no DEMO_CREDENTIALS → normal login screen + flow.
test.describe('dev build - folders', () => {
  test('imported folders persist into the encrypted blob (save → reopen)', async ({ page, context }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    const { password, secret } = await createVault(page);

    // Plain-JSON import file (accepted by the DEV shortcut) with entries + folders.
    const importPath = path.join(process.cwd(), 'test-results', 'import-fixture.json');
    fs.mkdirSync(path.dirname(importPath), { recursive: true });
    fs.writeFileSync(importPath, JSON.stringify({
      entries: [{
        id: 'beta-1', name: 'Beta', fields: [], tags: ['work'],
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      }],
      _folders: [{ id: 'f-imported', name: 'Imported', entryIds: ['beta-1'] }]
    }, null, 2));

    await page.setInputFiles('#import-file', importPath);
    // Empty vault → direct apply (no modal). Entry + folder are now in the DOM blob.
    await expect(page.locator('#entries-list')).toContainText('Beta');

    const savedHtml = await saveVault(page);
    const reopenPath = writeReopenFile(savedHtml, 'reopen-import-folders.html');

    const page2 = await context.newPage();
    await page2.goto(reopenPath);
    await page2.locator('#master-password').fill(password);
    await page2.locator('#secret-key').fill(secret);
    await page2.locator('[data-action="login"]').click();
    await expect(page2.locator('#app-screen')).toBeVisible();

    // The imported folder must have survived the save → reopen cycle (i.e. was in the blob).
    const item = page2.locator('.folder-sidebar-item', { hasText: 'Imported' });
    await expect(item).toHaveCount(1);
    await expect(item.locator('.folder-sidebar-count')).toHaveText('1');
  });

  test('deleting an entry removes it from its folder (save → reopen)', async ({ page, context }) => {
    const acceptDialogs = p => p.on('dialog', d => d.accept()); // DEV: confirmWithMasterPassword uses native confirm()
    await stubFsApi(page);
    acceptDialogs(page);
    await page.goto('/dist/dev.html');
    const { password, secret } = await createVault(page);

    await addEntry(page, 'Alpha');

    // Create folder "Work" and assign Alpha via the manual search.
    await page.locator('[data-action="folder-new"]').click();
    await expect(page.locator('#folder-modal')).toHaveClass(/active/);
    await page.locator('#folder-name-input').fill('Work');
    await page.locator('#folder-assign-search').fill('alpha');
    await page.locator('#folder-assign-results [data-action="folder-assign-add"]').click();
    await page.locator('[data-action="folder-save"]').click();
    await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);

    const item = page.locator('.folder-sidebar-item', { hasText: 'Work' });
    await expect(item.locator('.folder-sidebar-count')).toHaveText('1');

    // Save → reopen to prove the assignment persisted.
    let savedHtml = await saveVault(page);
    let reopenPath = writeReopenFile(savedHtml, 'reopen-folder-assign.html');
    const page2 = await context.newPage();
    acceptDialogs(page2);
    await stubFsApi(page2); // per-page init script: page2 must also force the download fallback (it saves later)
    await page2.goto(reopenPath);
    await page2.locator('#master-password').fill(password);
    await page2.locator('#secret-key').fill(secret);
    await page2.locator('[data-action="login"]').click();
    await expect(page2.locator('#app-screen')).toBeVisible();
    const item2 = page2.locator('.folder-sidebar-item', { hasText: 'Work' });
    await expect(item2.locator('.folder-sidebar-count')).toHaveText('1');

    // Delete the entry via the view modal (DEV confirm auto-accepted).
    await page2.locator('.entry-card', { hasText: 'Alpha' }).click();
    await expect(page2.locator('#view-modal')).toHaveClass(/active/);
    await page2.locator('#view-delete-btn').click();

    // Wait for the async delete (native confirm + re-encrypt) to finish: the entry
    // must be gone from the list and the folder count must drop to 0.
    await expect(page2.locator('.entry-card', { hasText: 'Alpha' })).toHaveCount(0);
    await expect(page2.locator('.folder-sidebar-item', { hasText: 'Work' }).locator('.folder-sidebar-count')).toHaveText('0');

    // Reopen again - the folder must no longer reference the deleted entry.
    savedHtml = await saveVault(page2);
    reopenPath = writeReopenFile(savedHtml, 'reopen-folder-cleanup.html');
    const page3 = await context.newPage();
    acceptDialogs(page3);
    await stubFsApi(page3); // keep every page on the download fallback (init scripts are per-page)
    await page3.goto(reopenPath);
    await page3.locator('#master-password').fill(password);
    await page3.locator('#secret-key').fill(secret);
    await page3.locator('[data-action="login"]').click();
    await expect(page3.locator('#app-screen')).toBeVisible();

    const item3 = page3.locator('.folder-sidebar-item', { hasText: 'Work' });
    await expect(item3).toHaveCount(1);
    await expect(item3.locator('.folder-sidebar-count')).toHaveText('0');
  });
});
