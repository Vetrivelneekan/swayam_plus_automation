import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { MailpitApi } from '@api/MailpitApi';
import type { UserRole } from '@models/types';
import {
  defaultContextOptions,
  ensureLiveRoleSession,
  openRoleContext,
} from '@fixtures/auth.fixture';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';

/** Resolves the preferred reusable email for a non-admin role from AccountStore or .env. */
export function resolveReusableEmail(role: Exclude<UserRole, 'admin'>): string {
  const cached = AccountStore.load();
  switch (role) {
    case 'learner':
      return cached.learner?.email || Env.staticLearnerEmail;
    case 'partner':
      return cached.partner?.email || Env.staticPartnerEmail;
    case 'employer':
      return cached.employer?.email || Env.staticEmployerEmail;
    case 'pic':
      return cached.pic?.email || Env.staticPicEmail;
    case 'nodal':
      return Env.staticNodalEmail;
  }
}

/**
 * Ensures an isolated BrowserContext for the given role is live on Preprod,
 * refreshing expired server sessions automatically via Mailpit + TotpStore.
 */
export async function openLiveRoleContext(
  browser: Browser,
  role: Exclude<UserRole, 'admin'>,
  probeRoute: string,
  mailpit: MailpitApi
): Promise<{ context: BrowserContext; page: Page; email: string }> {
  const email = resolveReusableEmail(role);
  if (!email) {
    throw new Error(`No cached or static email available for role "${role}".`);
  }
  const state = await ensureLiveRoleSession(browser, role, email, probeRoute, mailpit);
  if (state === 'missing') {
    throw new Error(`Unable to establish live session for role "${role}" (${Env.maskEmail(email)}).`);
  }
  const { context, page } = await openRoleContext(browser, role);
  return { context, page, email };
}

/** Verifies every authenticated role is blocked from other roles' private portals and admin routes. */
export async function assertCrossRolePortalIsolation(
  page: Page,
  roleName: string,
  disallowedRoutes: string[]
): Promise<void> {
  for (const route of disallowedRoutes) {
    const res = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    const finalPath = new URL(page.url()).pathname;
    const status = res?.status() ?? 200;
    let redirectedAway = !finalPath.startsWith(route);
    if (!redirectedAway && ![401, 403, 404].includes(status)) {
      await page.waitForTimeout(400);
      redirectedAway = !new URL(page.url()).pathname.startsWith(route);
    }
    const isBlockedInDom = redirectedAway || [401, 403, 404].includes(status)
      ? true
      : await page
          .locator('body')
          .innerText({ timeout: 5_000 })
          .then((t) => /forbidden|unauthorized|access denied|not authorized|permission|sign in|welcome!|something went wrong|not found/i.test(t))
          .catch(() => false);
    expect(
      [401, 403, 404].includes(status) || redirectedAway || isBlockedInDom,
      `Role "${roleName}" MUST NOT gain unauthorized access to ${route} (got status=${status}, finalUrl=${page.url()})`
    ).toBe(true);
  }
}

/** Verifies a guest (logged-out) context redirects to /login across protected routes. */
export async function assertGuestProtectedRoutesRedirect(
  browser: Browser,
  routes: string[]
): Promise<void> {
  const ctx = await browser.newContext(defaultContextOptions());
  try {
    const page = await ctx.newPage();
    for (const route of routes) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page, `Guest visiting ${route}`).toHaveURL(/\/login/i, { timeout: 15_000 });
    }
  } finally {
    await ctx.close();
  }
}
