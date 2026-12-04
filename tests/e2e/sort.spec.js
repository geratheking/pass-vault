import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, importFixture, fixtureEntry } from './helpers.js';

// Fixed timestamps (not "now") so every sort order is deterministic.
const ENTRIES = [
  fixtureEntry('s1', 'charlie', {
    createdAt: '2020-01-03T12:00:00', updatedAt: '2020-02-03T12:00:00', tags: ['home'],
  }),
  fixtureEntry('s2', 'Alice', {
    createdAt: '2020-01-02T12:00:00', updatedAt: '2020-02-02T12:00:00', tags: ['work'],
  }),
  fixtureEntry('s3', 'Bravo', {
    createdAt: '2020-01-01T12:00:00', updatedAt: '2020-02-01T12:00:00', tags: ['work'],
  }),
];

test('sorting: name asc/desc (case-insensitive), createdAt, updatedAt + persists across filters', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  await importFixture(page, { entries: ENTRIES });

  const names = page.locator('.entry-card .name');
  const sort = page.locator('#sort-select');
  await expect(names).toHaveCount(3);

  // Default: recently updated first.
  await expect(names).toHaveText(['charlie', 'Alice', 'Bravo']);

  // Name A-Z: case-insensitive ("charlie" sorts after "Bravo", not before "Alice").
  await sort.selectOption('name:asc');
  await expect(names).toHaveText(['Alice', 'Bravo', 'charlie']);

  await sort.selectOption('name:desc');
  await expect(names).toHaveText(['charlie', 'Bravo', 'Alice']);

  // createdAt: Bravo is oldest, charlie newest.
  await sort.selectOption('createdAt:asc');
  await expect(names).toHaveText(['Bravo', 'Alice', 'charlie']);
  await sort.selectOption('createdAt:desc');
  await expect(names).toHaveText(['charlie', 'Alice', 'Bravo']);

  // updatedAt: Bravo is least recently updated.
  await sort.selectOption('updatedAt:asc');
  await expect(names).toHaveText(['Bravo', 'Alice', 'charlie']);

  // The chosen order survives a tag filter: "work" keeps Alice + Bravo, still asc.
  await sort.selectOption('name:asc');
  await page.locator('#tags-filter-chips .tag-chip', { hasText: /^work$/ }).click();
  await expect(names).toHaveText(['Alice', 'Bravo']);
  await expect(sort).toHaveValue('name:asc');

  // …and survives clearing it.
  await page.locator('#clear-tags-btn').click();
  await expect(names).toHaveText(['Alice', 'Bravo', 'charlie']);
  await expect(sort).toHaveValue('name:asc');
});
