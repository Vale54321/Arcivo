import { defineConfig, devices } from '@playwright/test';

// Tests of the server that do not depend on the browser.
const testIgnore = 'conversion.spec.ts';

export default defineConfig({
  testDir: './tests',
  outputDir: './artifacts/test-results',
  forbidOnly: true,
  // A test that only passes on the second attempt should be visible as a
  // failure, not hidden by a retry.
  retries: 0,
  workers: 2,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: './artifacts/report', open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // Fail soon if a button is missing, not only when the whole test times out.
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 } },
    { name: 'firefox', testIgnore, use: { ...devices['Desktop Firefox'], deviceScaleFactor: 2 } },
    { name: 'webkit', testIgnore, use: { ...devices['Desktop Safari'] } },
    // Phones: small touch screens. These are the desktop engines with the
    // screen size and touch input of the device, not real phones.
    { name: 'iphone', testIgnore, use: { ...devices['iPhone 17'] } },
    { name: 'android', testIgnore, use: { ...devices['Pixel 10'] } },
  ],
});
