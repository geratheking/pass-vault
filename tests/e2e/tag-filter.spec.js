import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test('tag chips are OR: each additional chip widens the result set', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await addEntry(page, 'AlphaMail', 'a@example.com', ['work']);
  await addEntry(page, 'BetaWifi', 'b@example.com', ['home']);
  await addEntry(page, 'GammaBoth', 'c@example.com', ['work', 'home']);
  await expect(page.locator('.entry-card')).toHaveCount(3);

  // Deterministic row order for the name assertions below.
  await page.locator('#sort-select').selectOption('name:asc');

  const chip = tag => page.locator('#tags-filter-chips .tag-chip', { hasText: new RegExp(`^${tag}$`, 'i') });
  const names = page.locator('.entry-card .name');

  // One chip → entries carrying it.
  await chip('work').click();
  await expect(chip('work')).toHaveClass(/active/);
  await expect(names).toHaveText(['AlphaMail', 'GammaBoth']);
  await expect(page.locator('#clear-tags-btn')).toBeVisible();

  // Second chip → union: an entry matches if it has ANY selected tag (3, not 1).
  await chip('home').click();
  await expect(chip('home')).toHaveClass(/active/);
  await expect(names).toHaveText(['AlphaMail', 'BetaWifi', 'GammaBoth']);

  // Deactivating one chip narrows the union back to the remaining tag.
  await chip('work').click();
  await expect(chip('work')).not.toHaveClass(/active/);
  await expect(names).toHaveText(['BetaWifi', 'GammaBoth']);

  // Clear filters → all entries, no active chips.
  await page.locator('#clear-tags-btn').click();
  await expect(names).toHaveText(['AlphaMail', 'BetaWifi', 'GammaBoth']);
  await expect(page.locator('#tags-filter-chips .tag-chip.active')).toHaveCount(0);
  await expect(page.locator('#clear-tags-btn')).toHaveClass(/hidden/);
});
