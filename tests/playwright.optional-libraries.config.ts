import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './optional-libraries',
  testMatch: 'compatibility.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['line'], ['html', { open: 'never' }], ['./optional-libraries/phase16-evidence-reporter.ts']] : [['line'], ['./optional-libraries/phase16-evidence-reporter.ts']],
  use: { trace: 'on-first-retry', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } }
  ]
});
