import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const baseURL = (process.env.BASE_URL ?? 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');
const isCI = Boolean(process.env.CI);
const retries = Number(process.env.RETRIES ?? (isCI ? 1 : 0));
const isHeadedCli = process.argv.includes('--headed');
if (isHeadedCli && !process.env.HEADLESS) {
  process.env.HEADLESS = 'false';
}
const headless = isHeadedCli ? false : (process.env.HEADLESS ?? 'true').toLowerCase() !== 'false';
const browserChannel =
  process.env.BROWSER_CHANNEL?.trim() ||
  (!headless && process.platform === 'win32' ? 'chrome' : undefined);
const slowMo = Number(process.env.PW_SLOW_MO ?? '0');
const timeout = Number(process.env.DEFAULT_TIMEOUT_MS ?? 300_000);
const expectTimeout = Number(process.env.EXPECT_TIMEOUT_MS ?? 15_000);
const liveChecklist = (process.env.LIVE_CHECKLIST ?? 'true').toLowerCase() !== 'false';

// Strip deviceScaleFactor/viewport when headed so viewport: null scales & reflows dynamically on window resize
const { deviceScaleFactor: desktopScale, viewport: _desktopVp, ...desktopRaw } = devices['Desktop Chrome'];
const desktopBase = Object.fromEntries(Object.entries(desktopRaw).filter(([k]) => k !== 'screen'));
const desktopProjectUse = headless
  ? { ...desktopBase, deviceScaleFactor: desktopScale, viewport: { width: 1920, height: 1080 } }
  : { ...desktopBase, viewport: null as null };
const launchOptions =
  !headless || slowMo > 0
    ? {
        ...(slowMo > 0 ? { slowMo } : {}),
        ...(!headless ? { args: ['--start-maximized'] } : {}),
      }
    : undefined;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: isCI,
  retries,
  workers: 1,
  timeout,
  expect: {
    timeout: expectTimeout,
  },
  reporter: liveChecklist
    ? [
        ['./src/utils/CustomReporter.ts', { outputDir: 'reports' }],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
      ]
    : [
        ['list'],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['./src/utils/CustomReporter.ts', { outputDir: 'reports' }],
      ],
  use: {
    baseURL,
    headless,
    // Explicit EN locale guarantee for the 12-language SPA (Balaji Comment #2)
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    ...(browserChannel ? { channel: browserChannel } : {}),
    ...(launchOptions ? { launchOptions } : {}),
    // Headless uses 1920x1080; headed uses viewport: null + --start-maximized to fit any window resize
    viewport: headless ? { width: 1920, height: 1080 } : null,
    ignoreHTTPSErrors: true,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: process.env.PW_TRACE === 'true' ? 'retain-on-failure' : 'off',
    video: 'retain-on-failure',
    testIdAttribute: 'data-testid',
  },
  projects: [
    {
      name: 'partner',
      testMatch: /tests\/e2e\/01-partner-journey\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'employer',
      testMatch: /tests\/e2e\/02-employer-journey\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'learner',
      testMatch: /tests\/e2e\/03-learner-journey\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'e2e',
      testMatch: /tests\/e2e\/04-overall-e2e\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'rbac',
      testMatch: /tests\/e2e\/05-rbac-public-auth\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'partner-full',
      testMatch: /tests\/e2e\/06-partner-full-modules\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'employer-full',
      testMatch: /tests\/e2e\/07-employer-full-modules\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'learner-full',
      testMatch: /tests\/e2e\/08-learner-full-modules\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'admin-full',
      testMatch: /tests\/e2e\/09-admin-full-modules\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'preprod-full',
      testMatch: /tests\/e2e\/10-preprod-full-coverage\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'smoke',
      testMatch: /tests\/e2e\/11-smoke-suite\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'sanity',
      testMatch: /tests\/e2e\/12-sanity-negative-suite\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'regression',
      testMatch: /tests\/e2e\/13-regression-matrix\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'admin-regression',
      testMatch: /tests\/e2e\/14-admin-regression-suite\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'partner-regression',
      testMatch: /tests\/e2e\/15-pillar-partner-expanded\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'employer-regression',
      testMatch: /tests\/e2e\/16-pillar-employer-expanded\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'learner-regression',
      testMatch: /tests\/e2e\/17-pillar-learner-expanded\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'pillar-regression',
      testMatch: /tests\/e2e\/1[567]-pillar-.*\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'ctc',
      testMatch: /tests\/e2e\/(0[1-3]-.*-journey|ctc-\d{2}-.*)\.spec\.ts/,
      fullyParallel: false,
      timeout: 360_000,
      use: desktopProjectUse,
    },
    {
      name: 'ctc-smoke',
      testMatch: /tests\/e2e\/(0[1-3]-.*-journey|ctc-\d{2}-.*)\.spec\.ts/,
      grep: /@smoke/,
      fullyParallel: false,
      timeout: 360_000,
      use: desktopProjectUse,
    },
    {
      name: 'ctc-sanity',
      testMatch: /tests\/e2e\/ctc-\d{2}-.*\.spec\.ts/,
      grep: /@sanity/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'ctc-regression',
      testMatch: /tests\/e2e\/ctc-\d{2}-.*\.spec\.ts/,
      grep: /@regression/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'full',
      testMatch: /tests\/e2e\/0[5-8]-.*\.spec\.ts/,
      fullyParallel: false,
      timeout: 300_000,
      use: desktopProjectUse,
    },
    {
      name: 'setup',
      testMatch: /tests\/setup\/auth\.setup\.ts/,
      fullyParallel: false,
      timeout: 120_000,
      use: desktopProjectUse,
    },
    {
      name: 'api-smoke',
      testMatch: /tests\/api\/smoke\/.*\.spec\.ts/,
      fullyParallel: true,
      timeout: 60_000,
      use: desktopProjectUse,
    },
    {
      name: 'api',
      testMatch: /tests\/api\/.*\.spec\.ts/,
      fullyParallel: false,
      timeout: 90_000,
      use: desktopProjectUse,
    },
    {
      name: 'prod-verify',
      testMatch: /tests\/prod-verify\/.*\.spec\.ts/,
      fullyParallel: false,
      timeout: 120_000,
      use: desktopProjectUse,
    },
  ],
  outputDir: 'test-results',
});
