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
    // The certificate of Pocket ID is only made for the test run.
    ignoreHTTPSErrors: true,
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // Fail soon if a button is missing, not only when the whole test times out.
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Changes settings of the server that all other tests share.
    {
      name: 'setup',
      testMatch: '*.setup.ts',
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 },
    },
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 },
    },
    {
      name: 'firefox',
      dependencies: ['setup'],
      testIgnore,
      use: { ...devices['Desktop Firefox'], deviceScaleFactor: 2 },
    },
    { name: 'webkit', dependencies: ['setup'], testIgnore, use: { ...devices['Desktop Safari'] } },
    // Phones: small touch screens. These are the desktop engines with the
    // screen size and touch input of the device, not real phones.
    { name: 'iphone', dependencies: ['setup'], testIgnore, use: { ...devices['iPhone 17'] } },
    { name: 'android', dependencies: ['setup'], testIgnore, use: { ...devices['Pixel 10'] } },
  ],
});
