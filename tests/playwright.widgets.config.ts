import { defineConfig, devices } from '@playwright/test';

// Behaviour of the built-in widgets in a real production build of a small VX application.
export default defineConfig({
  testDir: './widgets',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  // Playwright's Firefox now and then never reports that a page finished loading, although the page is
  // complete and no request is pending (measured: about 1 navigation in 100, none in Chromium or WebKit).
  // One retry covers that; a real defect fails twice.
  retries: 1,
  ...(process.env['CI'] ? { workers: 2 } : {}),
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: process.env['CI'] ? [['line'], ['html', { open: 'never', outputFolder: 'playwright-report/widgets' }]] : [['list']],
  outputDir: 'test-results/widgets',
  webServer: {
    command: 'node ../packages/core/dist/cli/cli.js build widgets/app --no-incremental && node ../packages/core/dist/cli/cli.js preview widgets/app --port 4189',
    url: 'http://127.0.0.1:4189/',
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000
  },
  use: {
    baseURL: 'http://127.0.0.1:4189',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } }
  ]
});
