import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, importFixture, fixtureEntry } from './helpers.js';

// Fixed timestamps spread over years so the date-range bounds are unambiguous.
const ENTRIES = [
  fixtureEntry('a1', 'Old', {
    createdAt: '2020-01-01T12:00:00', updatedAt: '2023-01-01T12:00:00',
  }),
  fixtureEntry('a2', 'Early', {
    createdAt: '2021-06-15T00:00:00', updatedAt: '2021-06-15T12:00:00', // exactly at the "from" midnight
  }),
  fixtureEntry('a3', 'Mid', {
    createdAt: '2021-06-15T12:00:00', updatedAt: '2021-06-15T12:00:00',
  }),
  fixtureEntry('a4', 'Late', {
    createdAt: '2021-06-15T23:30:00', updatedAt: '2022-06-15T00:30:00', // late on the "to" day
  }),
  fixtureEntry('a5', 'New', {
    createdAt: '2022-12-31T12:00:00', updatedAt: '2022-12-31T12:00:00',
  }),
];

test('advanced search: date-range bounds (from/to, created/modified) filter the list', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  await importFixture(page, { entries: ENTRIES });

  await page.locator('#sort-select').selectOption('name:asc');
  const names = page.locator('.entry-card .name');
  await expect(names).toHaveText(['Early', 'Late', 'Mid', 'New', 'Old']);

  await page.locator('[data-action="adv-toggle"]').click();
  await expect(page.locator('#advanced-search-panel')).toBeVisible();

  const mode = page.locator('#adv-date-mode');
  const from = page.locator('#adv-date-from');
  const to = page.locator('#adv-date-to');

  // Created, single day → covers the whole day: midnight (Early) and 23:30 (Late) included.
  await mode.selectOption('created');
  await from.fill('2021-06-15');
  await to.fill('2021-06-15');
  await expect(names).toHaveText(['Early', 'Late', 'Mid']);

  // Mode switch: only Old was *modified* on 2023-01-01.
  await mode.selectOption('modified');
  await from.fill('2023-01-01');
  await to.fill('2023-01-01');
  await expect(names).toHaveText(['Old']);

  // From only (created) → from that date up to today, no upper bound.
  await mode.selectOption('created');
  await from.fill('2022-01-01');
  await to.fill('');
  await expect(names).toHaveText(['New']);

  // To only (created) → everything up to and including that day.
  await from.fill('');
  await to.fill('2021-06-15');
  await expect(names).toHaveText(['Early', 'Late', 'Mid', 'Old']);

  // Clearing both bounds restores the full list.
  await to.fill('');
  await expect(names).toHaveText(['Early', 'Late', 'Mid', 'New', 'Old']);
});
