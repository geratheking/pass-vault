import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  // Generous timeouts: the suite is serial and some tests run PBKDF2 (300k iterations)
  // repeatedly, so a loaded machine can briefly exceed 30s per test.
  timeout: 60000,
  expect: { timeout: 10000 },
  // Tests write shared files into test-results/ and capture downloads → keep serial.
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    acceptDownloads: true,
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Builds + the seeded .svault run in globalSetup (tests/global-setup.mjs) so they happen
  // after Playwright wipes the output dir and regardless of server reuse. The webServer is
  // just the static server.
  globalSetup: './tests/global-setup.mjs',
  webServer: {
    command: 'node tests/server.mjs',
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
