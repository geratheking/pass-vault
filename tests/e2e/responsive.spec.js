import { test, expect } from '@playwright/test';
import { stubFsApi, createVault, addEntry } from './helpers.js';

// Responsive width band (src/vault/styles.css):
//   #app-screen            → max-width: 1600px + margin-inline: auto - above 1600 the content
//                            caps at 1600 and stays centered (no full-bleed on wide screens).
//   .main-content > *,     → min-width: 1000px, with .main-content { overflow-x: auto } - below
//   .entry-row             the floor the main column keeps its designed width and scrolls
//                            horizontally INSIDE .main-content; no page-level horizontal scroll.

async function setup(page) {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');
  await createVault(page);
  await addEntry(page, 'Gmail'); // one row so the list has measurable content
}

test('wide viewport (1920): content capped at 1600px and centered - no full-bleed', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await setup(page);

  const m = await page.evaluate(() => {
    const r = document.querySelector('#app-screen').getBoundingClientRect();
    return { width: r.width, left: r.left, right: window.innerWidth - r.right };
  });
  expect(m.width).toBeGreaterThanOrEqual(1599); // capped at the 1600px band
  expect(m.width).toBeLessThanOrEqual(1601);
  expect(Math.abs(m.left - m.right)).toBeLessThan(2); // centered in the window
});

test('mid viewport (1280): shell fills the window - cap not yet in play', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);

  const m = await page.evaluate(() => {
    const r = document.querySelector('#app-screen').getBoundingClientRect();
    return { width: r.width, docW: document.documentElement.clientWidth };
  });
  // Full-bleed up to the cap (docW accounts for a possible vertical scrollbar).
  expect(m.width).toBeGreaterThanOrEqual(Math.min(1600, m.docW) - 1);
  expect(m.width).toBeLessThanOrEqual(Math.min(1600, m.docW) + 1);
});

test('narrow viewport (960): no page-level h-scroll; main column scrolls inside .main-content', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  await setup(page);

  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const main = document.querySelector('#main-content');
    const row = document.querySelector('.entry-row');
    return {
      scrollW: doc.scrollWidth, clientW: doc.clientWidth,
      mainScrollW: main.scrollWidth, mainClientW: main.clientWidth,
      rowW: row ? row.getBoundingClientRect().width : null,
    };
  });
  expect(m.rowW).not.toBeNull(); // entry actually rendered
  // No page-level horizontal overflow…
  expect(m.scrollW).toBeLessThanOrEqual(m.clientW);
  // …the main column keeps its designed width and scrolls internally instead.
  expect(m.mainScrollW).toBeGreaterThan(m.mainClientW);
  // Rows keep the 1000px floor even though the container is narrower.
  expect(m.rowW).toBeGreaterThanOrEqual(998);
});

test('below the floor (800): same invariants hold', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await setup(page);

  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const main = document.querySelector('#main-content');
    const row = document.querySelector('.entry-row');
    return {
      scrollW: doc.scrollWidth, clientW: doc.clientWidth,
      mainScrollW: main.scrollWidth, mainClientW: main.clientWidth,
      rowW: row ? row.getBoundingClientRect().width : null,
    };
  });
  expect(m.rowW).not.toBeNull();
  expect(m.scrollW).toBeLessThanOrEqual(m.clientW); // no page-level h-scroll
  expect(m.mainScrollW).toBeGreaterThan(m.mainClientW); // internal scroll instead
  expect(m.rowW).toBeGreaterThanOrEqual(998); // floor holds
});

// Minimum supported width = 1280px with the folder sidebar OPEN: nothing is cut off and the main
// column does not need to scroll sideways (row action buttons fully visible).
test('1280 with the sidebar open: rows fit, action buttons fully visible', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await expect(page.locator('#sidebar')).not.toHaveClass(/collapsed/);
  const m = await page.evaluate(() => {
    const main = document.querySelector('#main-content');
    const mainR = main.getBoundingClientRect();
    const del = document.querySelector('.entry-row [data-action="delete"]').getBoundingClientRect();
    const add = document.getElementById('add-entry-btn').getBoundingClientRect();
    return { mainScrollW: main.scrollWidth, mainClientW: main.clientWidth, mainRight: mainR.right, delRight: del.right, addRight: add.right };
  });
  expect(m.mainScrollW).toBeLessThanOrEqual(m.mainClientW);
  expect(m.delRight).toBeLessThanOrEqual(m.mainRight);
  expect(m.addRight).toBeLessThanOrEqual(m.mainRight);
});

test('below 1280 the sidebar auto-collapses; the toggle still opens it; growing back re-opens it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await setup(page);
  const sidebar = page.locator('#sidebar');
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(sidebar).toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(sidebar).not.toHaveClass(/collapsed/); // was auto-collapsed → restored
  // An explicit collapse is respected when the window grows again.
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.locator('#sidebar-toggle-btn').click(); // user opens it while narrow
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await page.locator('#sidebar-toggle-btn').click(); // …and closes it again
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(sidebar).toHaveClass(/collapsed/);
});
