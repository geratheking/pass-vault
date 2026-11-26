import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, importFixture, fixtureEntry } from './helpers.js';

const ENTRIES = [
  fixtureEntry('b1', 'Alpha', { createdAt: '2021-01-01T12:00:00', updatedAt: '2021-01-01T12:00:00' }),
  fixtureEntry('b2', 'Bravo', { createdAt: '2021-01-02T12:00:00', updatedAt: '2021-01-02T12:00:00' }),
  fixtureEntry('b3', 'Charlie', { createdAt: '2021-01-03T12:00:00', updatedAt: '2021-01-03T12:00:00' }),
];

test('batch select: select-all, move to folder, clear, and delete', async ({ page }) => {
  const acceptDialogs = p => p.on('dialog', d => d.accept()); // DEV: MP confirm = native confirm()
  acceptDialogs(page);

  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  await importFixture(page, { entries: ENTRIES });
  await expect(page.locator('.entry-card')).toHaveCount(3);

  // Empty folder to move into.
  await page.locator('[data-action="folder-new"]').click();
  await expect(page.locator('#folder-modal')).toHaveClass(/active/);
  await page.locator('#folder-name-input').fill('Work');
  await page.locator('[data-action="folder-save"]').click();
  await expect(page.locator('#folder-modal')).not.toHaveClass(/active/);
  const folderItem = page.locator('.folder-sidebar-item', { hasText: 'Work' });

  const batchBar = page.locator('#batch-bar');
  const batchCount = page.locator('#batch-count');
  const deleteBtn = page.locator('[data-action="batch-delete"]');
  const moveSelect = page.locator('#batch-move-select');
  const rowCheck = name => page.locator('.entry-card', { hasText: name }).locator('input.row-select');

  // Nothing selected → actions disabled.
  await expect(batchCount).toHaveText('0 selected');
  await expect(deleteBtn).toBeDisabled();
  await expect(moveSelect).toBeDisabled();

  // Select two rows.
  await rowCheck('Alpha').check();
  await rowCheck('Bravo').check();
  await expect(batchCount).toHaveText('2 selected');
  await expect(batchBar).toHaveClass(/has-selection/);
  await expect(deleteBtn).toBeEnabled();
  await expect(moveSelect).toBeEnabled();

  // Move them into the folder; selection clears and the sidebar count updates.
  await moveSelect.selectOption({ label: 'Work' });
  await expect(folderItem.locator('.folder-sidebar-count')).toHaveText('2');
  await expect(batchCount).toHaveText('0 selected');
  await expect(deleteBtn).toBeDisabled();

  // Folder filter shows only the moved entries.
  await folderItem.click();
  await expect(page.locator('.entry-card')).toHaveCount(2);
  await folderItem.click();
  await expect(page.locator('.entry-card')).toHaveCount(3);

  // Select-all / Clear All.
  await page.locator('#select-all-check').check();
  await expect(batchCount).toHaveText('3 selected');
  await expect(page.locator('.entry-card input.row-select:checked')).toHaveCount(3);
  await page.locator('[data-action="batch-clear"]').click();
  await expect(batchCount).toHaveText('0 selected');
  await expect(page.locator('.entry-card input.row-select:checked')).toHaveCount(0);
  await expect(page.locator('#select-all-check')).not.toBeChecked();

  // Batch delete (native DEV confirm auto-accepted).
  await rowCheck('Charlie').check();
  await expect(batchCount).toHaveText('1 selected');
  await deleteBtn.click();
  await expect(page.locator('.entry-card', { hasText: 'Charlie' })).toHaveCount(0);
  await expect(page.locator('.entry-card')).toHaveCount(2);
  await expect(batchCount).toHaveText('0 selected');
});
