import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry, saveVault, writeReopenFile } from './helpers.js';

test('hosted build: ? before the title opens a tooltip with the Download link; offline build has none', async ({ page }) => {
  await page.goto('/dist/web/generator/index.html');
  const tip = page.locator('#hosted-tip');
  await expect(tip).toBeHidden();
  await page.locator('#hosted-help').click();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Nothing is sent to the server');
  await expect(tip.locator('a.btn')).toHaveAttribute('href', /\/releases\/latest\/$/);
  // The tooltip opens under the ? button.
  const btn = await page.locator('#hosted-help').boundingBox();
  const box = await tip.boundingBox();
  expect(box.y).toBeGreaterThan(btn.y + btn.height);
  // Outside click closes it.
  await page.mouse.click(5, 5);
  await expect(tip).toBeHidden();

  await page.goto('/dist/vault-generator.html');
  await expect(page.locator('#hosted-help')).toHaveCount(0);
  await expect(page.locator('#hosted-tip')).toHaveCount(0);
});

test('a vault created online is saved without the online-only ? and tooltip, and still unlocks', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/web/generator/index.html');
  const { password, secret, emptyHtml } = await createVault(page);
  expect(emptyHtml).not.toContain('id="hosted-help"');
  expect(emptyHtml).not.toContain('id="hosted-tip"');

  await addEntry(page, 'Online entry');
  const savedHtml = await saveVault(page);
  expect(savedHtml).not.toContain('id="hosted-help"');
  expect(savedHtml).not.toContain('id="hosted-tip"');

  const page2 = await context.newPage();
  await page2.goto(writeReopenFile(savedHtml, 'reopen-hosted.html'));
  await expect(page2.locator('#hosted-help')).toHaveCount(0);
  await page2.locator('#master-password').fill(password);
  await page2.locator('#secret-key').fill(secret);
  await page2.locator('[data-action="login"]').click();
  await expect(page2.locator('#entries-list')).toContainText('Online entry');
});

test('hosted viewer (dist/web/viewer/) loads a .svault and unlocks', async ({ page }) => {
  await page.goto('/dist/web/viewer/');
  await expect(page.locator('#file-screen')).toHaveClass(/active/);
  await page.setInputFiles('#file-input', 'test-results/ios-test.svault');
  await page.locator('#master-password').fill('demo-vault-2026');
  await page.locator('#secret-key').fill('VLTDEM23456789ABCDEF');
  await page.locator('[data-action="unlock"]').click();
  await expect(page.locator('.entry-card').first()).toBeVisible();
});
