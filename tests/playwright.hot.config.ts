import { defineConfig, devices } from '@playwright/test';

// What happens on the screen when a file is saved while the dev server runs.
// The tests edit the files of the fixture, so they run one at a time.
export default defineConfig({
  testDir: './hot',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env['CI'] ? [['line'], ['html', { open: 'never', outputFolder: 'playwright-report/hot' }]] : [['list']],
  outputDir: 'test-results/hot',
  webServer: {
    command: 'node ../packages/core/dist/cli/cli.js dev hot/app',
    url: 'http://localhost:4190/',
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000
  },
  use: {
    baseURL: 'http://localhost:4190',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
