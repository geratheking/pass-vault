import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test('folder CRUD: create, rename, sidebar search, manual assign, collapse, delete', async ({ page }) => {
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); }); // DEV confirm = native confirm()

  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);

  const sidebarItem = name => page.locator('.folder-sidebar-item', { hasText: name });
  // Edit/delete icons only render on :hover of the sidebar item.
  const folderAction = async (name, action) => {
    await sidebarItem(name).hover();
    await sidebarItem(name).locator(`[data-action="${action}"]`).click();
  };

  // Create a folder (no entries).
  await page.locator('[data-action="folder-new"]').click();
  await expect(page.locator('#folder-modal')).toHaveClass(/active/);
  await expect(page.locator('#folder-modal-title')).toHaveText('New Folder');
  await page.locator('#folder-name-input').fill('Work');
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);
  await expect(sidebarItem('Work')).toHaveCount(1);
  await expect(sidebarItem('Work').locator('.folder-sidebar-count')).toHaveText('0');

  // Edit/rename: the modal pre-fills the current name (no duplicate on save).
  await folderAction('Work', 'folder-edit');
  await expect(page.locator('#folder-modal')).toHaveClass(/active/);
  await expect(page.locator('#folder-modal-title')).toHaveText('Edit Folder');
  await expect(page.locator('#folder-name-input')).toHaveValue('Work');
  await page.locator('#folder-name-input').fill('Office');
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);
  await expect(sidebarItem('Office')).toHaveCount(1);
  await expect(sidebarItem('Work')).toHaveCount(0);

  // A second folder for the sidebar search.
  await page.locator('[data-action="folder-new"]').click();
  await page.locator('#folder-name-input').fill('Personal');
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(2);

  const folderSearch = page.locator('#folder-search-input');
  await folderSearch.fill('off');
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(1);
  await expect(sidebarItem('Office')).toHaveCount(1);
  await folderSearch.fill('zzz');
  await expect(page.locator('#folder-list-container')).toContainText('No folders match');
  await folderSearch.fill('');
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(2);

  // Manual assign: the result list is hidden while the query is empty.
  await addEntry(page, 'Mail');
  await folderAction('Office', 'folder-edit');
  await expect(page.locator('#folder-assign-results')).toBeHidden();
  await page.locator('#folder-assign-search').fill('mai');
  await expect(page.locator('#folder-assign-results')).toBeVisible();
  await expect(page.locator('#folder-assign-results')).toContainText('Mail');
  await page.locator('#folder-assign-results [data-action="folder-assign-add"]').click();
  await expect(page.locator('#folder-entries-area')).toContainText('Mail');

  // Remove, then re-add, then save.
  await page.locator('#folder-entries-area [data-action="folder-remove-entry"]').click();
  await expect(page.locator('#folder-entries-area')).toContainText('No entries assigned.');
  await page.locator('#folder-assign-results [data-action="folder-assign-add"]').click();
  await page.locator('[data-action="folder-save"]').click();
  await expect(sidebarItem('Office').locator('.folder-sidebar-count')).toHaveText('1');

  // Clicking the folder filters the list; clicking again clears the filter.
  await sidebarItem('Office').click();
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('Mail');
  await expect(page.locator('#page-title')).toContainText('Office');
  await sidebarItem('Office').click();
  await expect(page.locator('.entry-card')).toHaveCount(1); // the only entry either way

  // Collapse / expand the sidebar.
  await page.locator('#sidebar-toggle-btn').click();
  await expect(page.locator('#sidebar')).toHaveClass(/collapsed/);
  await expect(page.locator('#main-content')).toHaveClass(/full-width/);
  await page.locator('#sidebar-toggle-btn').click();
  await expect(page.locator('#sidebar')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#main-content')).not.toHaveClass(/full-width/);

  // Delete an empty folder - no confirmation.
  await folderAction('Personal', 'folder-delete');
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(1);

  // Delete a folder that has entries - a choice dialog; "folder only" keeps the entry.
  await folderAction('Office', 'folder-delete');
  await expect(page.locator('#folder-delete-modal')).toHaveClass(/active/);
  await page.locator('[data-action="folder-delete-keep"]').click();
  await expect(page.locator('#folder-delete-modal')).not.toHaveClass(/active/);
  await expect(page.locator('.folder-sidebar-item')).toHaveCount(0);
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#entries-list')).toContainText('Mail');

  // No native browser dialogs - the choice is an in-app modal.
  expect(dialogs).toEqual([]);
});
