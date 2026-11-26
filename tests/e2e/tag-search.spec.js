import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

test('tag chips stay on one row; the tag search input filters visible tags', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await addEntry(page, 'WorkMail', 'user@example.com', ['work']);
  await addEntry(page, 'HomeNet', 'wifi-pass-123', ['home']);

  const workChip = page.locator('#tags-filter-chips .tag-chip', { hasText: 'work' });
  const homeChip = page.locator('#tags-filter-chips .tag-chip', { hasText: 'home' });
  await expect(workChip).toBeVisible();
  await expect(homeChip).toBeVisible();

  // Chips stay on a single row and never wrap into extra rows.
  const flexWrap = await page.locator('#tags-filter-chips').evaluate(el => getComputedStyle(el).flexWrap);
  expect(flexWrap).toBe('nowrap');

  // Activate the "home" filter first, then hide its chip with the search text -
  // the active filter must stay applied (Clear button stays visible, list filtered).
  await homeChip.click();
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await expect(page.locator('#clear-tags-btn')).toBeVisible();

  await page.locator('#tag-search-input').fill('wo');
  await expect(workChip).toBeVisible(); // matching chip stays visible
  await expect(homeChip).toHaveCount(0); // hidden by the search text…
  await expect(page.locator('#clear-tags-btn')).toBeVisible(); // …but its filter is still active
  await expect(page.locator('.entry-card')).toHaveCount(1);

  // Clearing the search brings the (still-active) chip back.
  await page.locator('#tag-search-input').fill('');
  await expect(homeChip).toBeVisible();
  await expect(homeChip).toHaveClass(/active/);

  // No match → hint instead of an empty bar.
  await page.locator('#tag-search-input').fill('zzz');
  await expect(page.locator('#tags-filter-chips')).toContainText('No matching tags');
});
