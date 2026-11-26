import { test, expect } from '@playwright/test';
import { stubFsApi } from './helpers.js';

test('fresh template shows the create flow, no vault yet', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await expect(page.locator('#master-password')).toBeVisible();
  await expect(page.locator('[data-action="create-vault"]')).toBeVisible();
  // Create mode → confirm-password field is shown; secret field hidden until a vault exists.
  await expect(page.locator('#confirm-pw-group')).toBeVisible();
  await expect(page.locator('#secret-key-group')).toBeHidden();
});
