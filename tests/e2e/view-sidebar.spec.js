import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test('view sidebar closes on backdrop click; clicks inside the panel keep it open', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);
  await addEntry(page, 'Backdrop');

  // Open the view sidebar.
  await page.locator('.entry-card', { hasText: 'Backdrop' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);

  // Click the dimmed backdrop (left edge - outside the right-docked panel) → closes.
  await page.locator('#view-modal').click({ position: { x: 5, y: 200 } });
  await expect(page.locator('#view-modal')).not.toHaveClass(/active/);

  // Reopen; clicking inside the panel must NOT close it.
  await page.locator('.entry-card', { hasText: 'Backdrop' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);
  await page.locator('#view-body').click({ position: { x: 20, y: 20 } });
  await expect(page.locator('#view-modal')).toHaveClass(/active/);

  // ✕ still works.
  await page.locator('#view-modal .modal-header [data-action="view-close"]').click();
  await expect(page.locator('#view-modal')).not.toHaveClass(/active/);
});
