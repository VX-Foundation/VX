import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'./product-proof/pp5',
  testMatch:'production-artifacts.spec.ts',
  fullyParallel:false,
  workers:1,
  forbidOnly:Boolean(process.env['CI']),
  retries:process.env['CI']?1:0,
  timeout:45_000,
  reporter:process.env['CI']
    ? [['line'],['html',{open:'never',outputFolder:'playwright-report/product-proof-pp5'}],['./product-proof/pp5/evidence-reporter.ts']]
    : [['list'],['./product-proof/pp5/evidence-reporter.ts']],
  outputDir:'test-results/product-proof-pp5',
  webServer:[
    {command:'node product-proof/pp5/serve-project.mjs artifacts/product-proof/pp5-projects/pp5-pure 4321',url:'http://127.0.0.1:4321/',reuseExistingServer:false,timeout:60_000},
    {command:'node product-proof/pp5/serve-project.mjs artifacts/product-proof/pp5-projects/pp5-react 4322',url:'http://127.0.0.1:4322/',reuseExistingServer:false,timeout:60_000},
    {command:'node product-proof/pp5/serve-project.mjs artifacts/product-proof/pp5-projects/pp5-vue 4323',url:'http://127.0.0.1:4323/',reuseExistingServer:false,timeout:60_000},
    {command:'node product-proof/pp5/serve-project.mjs artifacts/product-proof/pp5-projects/pp5-svelte 4324',url:'http://127.0.0.1:4324/',reuseExistingServer:false,timeout:60_000}
  ],
  use:{trace:'retain-on-failure',screenshot:'only-on-failure',video:'retain-on-failure',locale:'en-US',timezoneId:'UTC'},
  projects:[
    {name:'chromium',use:{...devices['Desktop Chrome']}},
    {name:'firefox',use:{...devices['Desktop Firefox']}},
    {name:'webkit',use:{...devices['Desktop Safari']}}
  ]
});
