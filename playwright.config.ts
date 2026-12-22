import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const baseURL = (process.env.BASE_URL ?? 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');
const isCI = Boolean(process.env.CI);
const workers = Number(process.env.WORKERS ?? (isCI ? 2 : 1));
const retries = Number(process.env.RETRIES ?? (isCI ? 2 : 1));
const headless = (process.env.HEADLESS ?? 'true').toLowerCase() !== 'false';
const timeout = Number(process.env.DEFAULT_TIMEOUT_MS ?? 45_000);
const expectTimeout = Number(process.env.EXPECT_TIMEOUT_MS ?? 15_000);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: isCI,
  retries,
  workers,
  timeout,
  expect: {
    timeout: expectTimeout,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['./src/utils/CustomReporter.ts', { outputDir: 'reports' }],
  ],
  use: {
    baseURL,
    headless,
    // Use 1920x1080 so long role navbars (Payments, Integration, Agency Portal) never occlude behind Search.
    viewport: { width: 1920, height: 1080 },
    ignoreHTTPSErrors: true,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    testIdAttribute: 'data-testid',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /tests\/setup\/.*\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: 'smoke',
      testMatch: /tests\/(ui\/learner\/smoke|api\/smoke\/health\.api)\.spec\.ts/,
      grep: /@smoke/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: 'api',
      testMatch: /tests\/api\/.*\.api\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'regression-ui',
      testMatch: /tests\/ui\/(learner|partner|admin|nodal|pic|employer)\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: 'e2e',
      testMatch: /tests\/ui\/e2e\/.*\.spec\.ts/,
      fullyParallel: false,
      workers: 1,
      timeout: 180_000,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: 'analysis',
      testMatch: /tests\/analysis\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
  ],
  outputDir: 'test-results',
});
