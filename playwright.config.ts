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
    ...(browserChannel ? { channel: browserChannel } : {}),
    ...(launchOptions ? { launchOptions } : {}),
    // Headless uses 1920x1080; headed uses viewport: null + --start-maximized to fit any window resize
    viewport: headless ? { width: 1920, height: 1080 } : null,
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
  ],
  outputDir: 'test-results',
});
