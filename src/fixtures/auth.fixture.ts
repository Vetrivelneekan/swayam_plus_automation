import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { UserRole } from '@models/types';
import type { MailpitApi } from '@api/MailpitApi';
import { LoginPage } from '@pages/LoginPage';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { TotpStore } from '@utils/TotpStore';

export function isSavedAuthValid(role: UserRole): boolean {
  const authPath = STATIC_DATA.authFile(role);
  if (!fs.existsSync(authPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(authPath, 'utf8')) as {
      cookies?: Array<{ name: string; expires?: number }>;
    };
    const session = parsed.cookies?.find((c) => c.name === 'sp_session');
    if (!session) return false;
    return !session.expires || session.expires * 1000 > Date.now() + 60_000;
  } catch {
    return false;
  }
}

/**
 * Verifies a saved role session against a live protected route (detecting server-side
 * `?stale=1` revocations) and auto-refreshes via Mailpit OTP + TotpStore when possible.
 */
export async function ensureLiveRoleSession(
  browser: Browser,
  role: UserRole,
  email: string,
  probeRoute: string,
  mailpit: MailpitApi
): Promise<'reused' | 'refreshed' | 'missing'> {
  const authPath = STATIC_DATA.authFile(role);
  const { context, page, hasSavedAuth } = await openRoleContext(browser, role);
  try {
    if (hasSavedAuth) {
      await page.goto(probeRoute, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      if (!/\/login/i.test(page.url())) {
        return 'reused';
      }
    }

    const canMailpit = Boolean(email && Env.mailpitUser && Env.mailpitPassword);
    const hasTotp =
      role === 'learner' ||
      Boolean(Env.getTotpSecret(role)) ||
      Boolean(TotpStore.get(role, email)) ||
      (Env.interactive2FA && process.stdin.isTTY);

    if (!canMailpit || !hasTotp) {
      return 'missing';
    }

    const login = new LoginPage(page);
    await login.completeLoginWithMailpit(email, role, mailpit);
    fs.mkdirSync(path.dirname(authPath), { recursive: true });
    await context.storageState({ path: authPath });
    return 'refreshed';
  } finally {
    await context.close();
  }
}

/** Shared context options: uses dynamic window sizing (`viewport: null`) when headed, 1920x1080 when headless. */
export function defaultContextOptions(): {
  viewport: { width: number; height: number } | null;
  ignoreHTTPSErrors: boolean;
} {
  return {
    viewport: Env.headless ? { width: 1920, height: 1080 } : null,
    ignoreHTTPSErrors: true,
  };
}

/**
 * Creates an isolated browser context per role so session cookies NEVER bleed across tabs.
 * Loads saved storageState from playwright/.auth/<role>.json when available and unexpired.
 */
export async function openRoleContext(
  browser: Browser,
  role: UserRole
): Promise<{ context: BrowserContext; page: Page; hasSavedAuth: boolean }> {
  const authPath = STATIC_DATA.authFile(role);
  const hasSavedAuth = isSavedAuthValid(role);
  const context = await browser.newContext({
    ...defaultContextOptions(),
    ...(hasSavedAuth ? { storageState: authPath } : {}),
  });
  const page = await context.newPage();
  return { context, page, hasSavedAuth };
}
