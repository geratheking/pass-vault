import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, importFixture, fixtureEntry } from './helpers.js';

test('view settings: Created at / Modified at toggle swaps the date under the entry name', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/dev.html');
  await createVault(page);

  // Distinct, fixed dates so the two modes render different text.
  await importFixture(page, {
    entries: [fixtureEntry('d1', 'Dated', {
      createdAt: '2020-01-02T12:00:00',
      updatedAt: '2021-03-04T12:00:00',
    })],
  });

  const meta = page.locator('.entry-card .meta');
  const createdBtn = page.locator('#date-mode-created');
  const modifiedBtn = page.locator('#date-mode-modified');

  // Default: created (en-GB → dd/mm/yyyy).
  await expect(createdBtn).toHaveClass(/active/);
  await expect(modifiedBtn).not.toHaveClass(/active/);
  await expect(meta).toHaveText('02/01/2020');

  // Switch to modified → active class moves and the date changes.
  await modifiedBtn.click();
  await expect(modifiedBtn).toHaveClass(/active/);
  await expect(createdBtn).not.toHaveClass(/active/);
  await expect(meta).toHaveText('04/03/2021');

  // …and back.
  await createdBtn.click();
  await expect(createdBtn).toHaveClass(/active/);
  await expect(meta).toHaveText('02/01/2020');
});
