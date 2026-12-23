import { defineConfig, devices } from '@playwright/test';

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
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], deviceScaleFactor: 2 } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    // Phones: small touch screens. These are the desktop engines with the
    // screen size and touch input of the device, not real phones.
    { name: 'iphone', use: { ...devices['iPhone 17'] } },
    { name: 'android', use: { ...devices['Pixel 10'] } },
  ],
});
