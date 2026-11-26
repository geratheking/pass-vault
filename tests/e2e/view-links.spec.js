import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('URL fields render as clickable links; https:// added when missing; masked until revealed', async ({ page, context }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  const { password, secret } = await createVault(page);

  // Entry with three URL fields: bare domain, explicit http scheme, encrypted.
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('Links');
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('login-val');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('pass-val');

  const addUrlField = async (value, encrypt) => {
    await page.locator('[data-action="field-picker-open"]').click();
    await page.locator('#field-picker button', { hasText: 'URL' }).click();
    const row = page.locator('.field-row').last();
    if (encrypt) await row.locator('.field-enc-toggle input[type=checkbox]').check();
    await row.locator('input.field-value-input').fill(value);
  };
  await addUrlField('example.com', false);            // bare → https:// added on view
  await addUrlField('http://insecure.example/page', false); // scheme kept, no double prefix
  await addUrlField('secret.example/hidden', true);   // encrypted → masked until eye press

  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  await page.locator('.entry-card', { hasText: 'Links' }).click();
  await expect(page.locator('#view-modal')).toHaveClass(/active/);

  const links = page.locator('#view-body a.view-link');
  await expect(links).toHaveCount(2); // the encrypted one is not in the DOM until revealed

  // Bare domain got https:// - in both href and displayed text (no double prefix anywhere).
  await expect(links.nth(0)).toHaveAttribute('href', 'https://example.com');
  await expect(links.nth(0)).toHaveText('https://example.com');
  await expect(links.nth(0)).not.toHaveAttribute('tabindex');

  // Explicit scheme untouched (no https://http://).
  await expect(links.nth(1)).toHaveAttribute('href', 'http://insecure.example/page');
  await expect(links.nth(1)).toHaveText('http://insecure.example/page');

  // Encrypted link: while hidden it is NOT in the page at all (placeholder only) - nothing to
  // click, focus, select or copy from the DOM - until the eye is pressed.
  // Two hidden fields here (the default Password + the encrypted URL); the URL is the last one.
  const encField = page.locator('#view-body .view-field').filter({ has: page.locator('.masked-sensitive') }).last();
  const encSpan = encField.locator('.masked-sensitive');
  await expect(encSpan.locator('a')).toHaveCount(0);
  await expect(encSpan).toHaveText('••••••••');
  expect(await page.locator('#view-body').innerHTML()).not.toContain('secret.example');

  // Reveal via the eye button → the real link is inserted, focusable/clickable.
  await encField.locator('.reveal-btn').click();
  await expect(encSpan).toHaveClass(/revealed/);
  const enc = encSpan.locator('a.view-link');
  await expect(enc).toHaveAttribute('href', /secret\.example\/hidden/);
  await expect(enc).toHaveCSS('pointer-events', 'auto');
  // Hide again → gone from the DOM.
  await encField.locator('.reveal-btn').click();
  await expect(encSpan.locator('a')).toHaveCount(0);

  // Functional: the non-masked link opens in a new tab.
  const [popup] = await Promise.all([
    context.waitForEvent('page'),
    links.nth(0).click(),
  ]);
  expect(popup.url()).toBe('https://example.com/');
  await popup.close();
});
