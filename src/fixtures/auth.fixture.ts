import fs from 'node:fs';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { UserRole } from '@models/types';
import { STATIC_DATA } from '@data/staticData';

/**
 * Creates an isolated browser context per role so session cookies NEVER bleed across tabs.
 * Loads saved storageState from playwright/.auth/<role>.json when available.
 */
export async function openRoleContext(
  browser: Browser,
  role: UserRole
): Promise<{ context: BrowserContext; page: Page; hasSavedAuth: boolean }> {
  const authPath = STATIC_DATA.authFile(role);
  const hasSavedAuth = fs.existsSync(authPath);
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    ignoreHTTPSErrors: true,
    ...(hasSavedAuth ? { storageState: authPath } : {}),
  });
  const page = await context.newPage();
  return { context, page, hasSavedAuth };
}
