import { test, expect } from '@playwright/test';
import { stubFsApi, createVault } from './helpers.js';

// Item 6: selects must not use the native arrow (which Opera/Chromium repaint gray on
// hover). We assert the custom-arrow CSS is actually applied to a live select.
test.describe('select styling (custom arrow, no native arrow)', () => {
  test('sort select uses appearance:none + a custom background arrow', async ({ page }) => {
    await stubFsApi(page);
    await page.goto('/dist/dev.html');
    await createVault(page);

    const sel = page.locator('#sort-select');
    await expect(sel).toBeVisible();

    const styles = await sel.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        appearance: cs.appearance,
        backgroundImage: cs.backgroundImage,
        backgroundRepeat: cs.backgroundRepeat,
        paddingRight: cs.paddingRight,
      };
    });

    // Native arrow removed (standard `appearance`; the `-webkit-appearance` fallback
    // in the CSS covers older Safari and is not exposed as a computed prop in Chromium).
    expect(styles.appearance).toBe('none');
    // Custom chevron arrow is applied from the --select-arrow data URI.
    expect(styles.backgroundImage).toContain('data:image/svg+xml');
    expect(styles.backgroundRepeat).toBe('no-repeat');
    // Room reserved on the right for the arrow.
    expect(parseFloat(styles.paddingRight)).toBeGreaterThanOrEqual(24);
  });
});
