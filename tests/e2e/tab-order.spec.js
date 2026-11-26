import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('entry modal tab order: name → per row (key → value → controls) → Save last', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('TabTest');

  // Functional: Tab from name lands on the FIRST field's key (label), then its value -
  // no other row's input in between.
  await page.locator('#entry-name').focus();
  await page.keyboard.press('Tab');
  let active = await page.evaluate(() => document.activeElement.className);
  expect(active).toContain('field-label-input');
  const firstRow = await page.evaluate(() => document.activeElement.closest('.field-row')?.dataset.fieldId);

  await page.keyboard.press('Tab');
  active = await page.evaluate(() => document.activeElement.className);
  expect(active).toContain('field-value-input');
  const valueRow = await page.evaluate(() => document.activeElement.closest('.field-row')?.dataset.fieldId);
  expect(valueRow).toBe(firstRow); // same row: key → value adjacency

  // Explicit indices: name=1; per row label < value < delete; rows strictly sequential.
  const order = await page.evaluate(() => {
    const modal = document.getElementById('entry-modal');
    const rows = [...modal.querySelectorAll('#dynamic-fields-container .field-row')];
    return {
      name: Number(document.getElementById('entry-name').tabIndex),
      rows: rows.map(r => ({
        label: Number(r.querySelector('.field-label-input').tabIndex),
        value: Number(r.querySelector('.field-value-input').tabIndex),
        del: Number(r.querySelector('.field-del-btn').tabIndex),
      })),
      cancel: Number([...modal.querySelectorAll('.modal-footer button')][0].tabIndex),
      save: Number(modal.querySelector('[data-action="entry-save"]').tabIndex),
    };
  });
  expect(order.name).toBe(1);
  for (const r of order.rows) {
    expect(r.label).toBeGreaterThan(order.name);
    expect(r.label).toBeLessThan(r.value); // key before value within a row
    expect(r.value).toBeLessThan(r.del);   // delete last within the row's block
  }
  for (let i = 1; i < order.rows.length; i++) {
    expect(order.rows[i].label).toBeGreaterThan(order.rows[i - 1].del); // rows sequential
  }
  expect(order.save).toBeGreaterThan(order.cancel);

  const maxAll = await page.evaluate(() => {
    const stops = [...document.getElementById('entry-modal').querySelectorAll('[data-tabseq]')];
    return Math.max(...stops.map(el => Number(el.tabIndex)));
  });
  expect(order.save).toBe(maxAll); // Save is the last stop in the modal

  // Closing the modal clears the explicit indices (no leak into the page tab order).
  await page.locator('#entry-modal [data-action="entry-close"]').first().click();
  // The draft has a typed name → the unsaved-changes guard asks first.
  await page.locator('[data-action="discard-confirm"]').click();
  await expect(page.locator('#entry-name')).not.toHaveAttribute('tabindex');
});
