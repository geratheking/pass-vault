import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('field names compare case-insensitively: one option in advanced search; both casings match', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // Entry Alpha: Login field renamed to lowercase "login" + text field "api key".
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Alpha');
  const rowA = page.locator('.field-row').nth(0);
  await rowA.locator('input.field-value-input').fill('alpha-login-val');
  await rowA.locator('input.field-label-input').fill('login'); // lowercase on purpose
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('pass-a');

  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: /^aa text$/i }).click(); // "Aa Text" - not "Multi-line text"
  const textRow = page.locator('.field-row').last();
  await textRow.locator('input.field-label-input').fill('api key');
  await textRow.locator('input.field-value-input').fill('alpha-api-1');

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // Entry Beta: default "Login" label + text field "API Key" (different casing).
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Beta');
  const rowB = page.locator('.field-row').nth(0);
  await rowB.locator('input.field-value-input').fill('beta-login-val');
  // label stays "Login" (default)
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('pass-b');

  await page.locator('[data-action="field-picker-open"]').click();
  await page.locator('#field-picker button', { hasText: /^aa text$/i }).click(); // "Aa Text" - not "Multi-line text"
  const textRowB = page.locator('.field-row').last();
  await textRowB.locator('input.field-label-input').fill('API Key');
  await textRowB.locator('input.field-value-input').fill('beta-api-1');

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  // Advanced search: "login"/"Login" and "api key"/"API Key" each collapse to ONE option.
  await page.locator('#search-adv-toggle').click();
  await expect(page.locator('#advanced-search-panel')).toBeVisible();
  const checks = page.locator('#adv-fields-checks label');
  await expect(checks.filter({ hasText: /login/i })).toHaveCount(1);
  await expect(checks.filter({ hasText: /^api key$/i })).toHaveCount(1);

  // Select the single "login" option - it must cover BOTH casings.
  await checks.filter({ hasText: /login/i }).locator('input').click();

  const card = (name) => page.locator('.entry-card', { hasText: name });
  await page.locator('#search-input').fill('alpha-login-val');
  await expect(card('Alpha')).toBeVisible();
  await expect(card('Beta')).toHaveCount(0);

  // Beta's differently-cased "Login" field is covered by the same checkbox.
  await page.locator('#search-input').fill('beta-login-val');
  await expect(card('Beta')).toBeVisible();
  await expect(card('Alpha')).toHaveCount(0);

  // Same for the api-key pair: one option, both casings match.
  await checks.filter({ hasText: /^api key$/i }).locator('input').click();
  await page.locator('#search-input').fill('alpha-api-1');
  await expect(card('Alpha')).toBeVisible();
  await expect(card('Beta')).toHaveCount(0);

  await page.locator('#search-input').fill('beta-api-1');
  await expect(card('Beta')).toBeVisible();
  await expect(card('Alpha')).toHaveCount(0);
});
