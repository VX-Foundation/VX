import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './pwa',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: process.env['CI']
    ? [['line'], ['html', { open: 'never', outputFolder: 'playwright-report/pwa' }], ['./pwa/evidence-reporter.ts']]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/pwa' }], ['./pwa/evidence-reporter.ts']],
  outputDir: 'test-results/pwa',
  webServer: {
    command: 'node pwa/prepare-fixture.mjs && node pwa/server.mjs',
    url: 'http://127.0.0.1:4187/__vx_pwa/health',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000
  },
  use: {
    baseURL: 'http://127.0.0.1:4187',
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  },
  projects: [
    { name: 'pwa-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'pwa-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'pwa-webkit', use: { ...devices['Desktop Safari'] } }
  ]
});
