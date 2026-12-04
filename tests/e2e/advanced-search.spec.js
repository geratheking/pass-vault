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

test('advanced search panel closes on an outside click or Escape, stays open inside the search area', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  await importFixture(page, { entries: ENTRIES });

  const panel = page.locator('#advanced-search-panel');
  const toggle = page.locator('[data-action="adv-toggle"]');

  await toggle.click();
  await expect(panel).toBeVisible();
  await page.locator('#adv-date-mode').selectOption('created');
  await page.locator('#search-input').click();
  await expect(panel).toBeVisible();

  await page.locator('.sidebar-header h3').click();
  await expect(panel).toBeHidden();

  await toggle.click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await toggle.click();
  await toggle.click();
  await expect(panel).toBeHidden();
});

test('advanced search fields: filter box, selected fields move to the right column, long lists scroll', async ({ page }) => {
  const labels = Array.from({ length: 20 }, (_, i) => `Field ${String(i + 1).padStart(2, '0')}`);
  const wide = fixtureEntry('w1', 'Wide', {
    createdAt: '2022-01-01T12:00:00', updatedAt: '2022-01-01T12:00:00',
    fields: labels.map((label, i) => ({ id: `w1-f${i}`, type: 'text', label, value: `value-${i + 1}`, encrypted: false })),
  });
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);
  await importFixture(page, { entries: [...ENTRIES, wide] });

  await page.locator('[data-action="adv-toggle"]').click();
  const available = page.locator('#adv-fields-checks label');
  const selected = page.locator('#adv-fields-selected label');
  await expect(available).toHaveCount(21); // 20 + Login
  await expect(page.locator('#adv-fields-selected')).toContainText('search looks in all fields');

  // More than 15 rows → the list scrolls instead of growing.
  const list = page.locator('#adv-fields-checks');
  expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);

  // The filter narrows the left list.
  await page.locator('#adv-field-search').fill('field 1');
  await expect(available).toHaveText(['Field 10', 'Field 11', 'Field 12', 'Field 13', 'Field 14', 'Field 15', 'Field 16', 'Field 17', 'Field 18', 'Field 19']);

  // Picking moves a field to the right; unticking it there moves it back.
  await available.filter({ hasText: 'Field 12' }).locator('input').click();
  await expect(selected).toHaveText(['Field 12']);
  await expect(available.filter({ hasText: 'Field 12' })).toHaveCount(0);
  await expect(page.locator('#adv-fields-selected-count')).toHaveText(' (1)');
  await selected.filter({ hasText: 'Field 12' }).locator('input').click();
  await expect(selected).toHaveCount(0);
  await expect(available.filter({ hasText: 'Field 12' })).toHaveCount(1);

  // A picked field limits the search; Clear restores searching in all fields.
  await page.locator('#adv-field-search').fill('');
  await available.filter({ hasText: 'Field 03' }).locator('input').click();
  await page.locator('#search-input').fill('value-5');
  await expect(page.locator('.entry-card .name')).toHaveCount(0);
  await page.locator('#adv-fields-clear').click();
  await expect(selected).toHaveCount(0);
  await expect(page.locator('.entry-card .name')).toHaveText(['Wide']);
});
