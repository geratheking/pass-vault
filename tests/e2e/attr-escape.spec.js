// B2 regression: user-controlled strings rendered into HTML *attribute* values (data-tag,
// data-label, option value…) must be escaped with escAttr - a tag containing `"` used to break
// out of the attribute and inject extra attributes (self-XSS). Pinned here via the tag chip bar.
import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

test('tag with a double quote cannot inject attributes into the rendered chip', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);

  const payload = 'a" data-injected="1'; // would close data-tag early and add a data-injected attribute

  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill('InjectionProbe');
  await page.locator('.field-row').nth(0).locator('input.field-value-input').fill('user@example.com');
  await page.locator('.field-row').nth(1).locator('input.field-value-input').fill('probe-pass');
  const tagInput = page.locator('#tags-input');
  await tagInput.fill(payload);
  await tagInput.press('Enter');
  await expect(page.locator('#entry-modal #tags-container .tag')).toHaveCount(1);
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);

  const chip = page.locator('#tags-filter-chips .tag-chip');
  await expect(chip).toHaveCount(1);
  // The full tag - quote included - must round-trip into the attribute value…
  await expect(chip).toHaveAttribute('data-tag', payload);
  // …and no foreign attribute may have been injected by the parser.
  await expect(await chip.getAttribute('data-injected')).toBeNull();
});
