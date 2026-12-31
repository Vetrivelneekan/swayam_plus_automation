import { expect, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import type { MailpitApi } from '@api/MailpitApi';
import type { UserRole } from '@models/types';
import {
  defaultContextOptions,
  ensureLiveRoleSession,
  isSavedAuthValid,
  openRoleContext,
} from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { PartnerPage } from '@pages/PartnerPage';
import { buildRunCode } from '@data/factory';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { TotpStore } from '@utils/TotpStore';
import { ensureEmployerReady } from './employerInternshipFlow';
import { ensurePartnerAndPicReady } from './partnerCourseFlow';

/** Resolves the preferred reusable email for a non-admin role from AccountStore, TotpStore, or .env. */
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
    case 'nodal': {
      if (cached.nodal?.email) return cached.nodal.email;
      const staticNodal = Env.staticNodalEmail;
      if (Env.getTotpSecret('nodal') || (staticNodal && TotpStore.get('nodal', staticNodal))) {
        return staticNodal;
      }
      return 'test.nodal.815484@testswayam.edu.in';
    }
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
  let email = resolveReusableEmail(role);
  if (!email) {
    throw new Error(`No cached or static email available for role "${role}".`);
  }

  let state = await ensureLiveRoleSession(browser, role, email, probeRoute, mailpit);
  if (state === 'missing' && isSavedAuthValid('admin')) {
    if (role === 'partner') {
      const info = await ensurePartnerAndPicReady(browser, mailpit, true);
      email = info.partnerEmail;
      state = await ensureLiveRoleSession(browser, 'partner', email, probeRoute, mailpit);
    } else if (role === 'pic') {
      const info = await ensurePartnerAndPicReady(browser, mailpit, true);
      email = info.picEmail;
      state = await ensureLiveRoleSession(browser, 'pic', email, probeRoute, mailpit);
    } else if (role === 'employer') {
      const info = await ensureEmployerReady(browser, mailpit, true);
      email = info.employerEmail;
      state = await ensureLiveRoleSession(browser, 'employer', email, probeRoute, mailpit);
    } else if (role === 'nodal') {
      email = await ensureLiveNodalAccount(browser, mailpit);
      state = 'reused';
    }
  }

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
      await page.waitForLoadState('networkidle', { timeout: 1_500 }).catch(() => {});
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


/** Captures a full-page failure screenshot into Playwright testInfo before manual context teardown. */
export async function attachFailureScreenshot(
  page: Page,
  testInfo: TestInfo,
  label = 'failure-screenshot'
): Promise<void> {
  try {
    if (!page.isClosed()) {
      const body = await page.screenshot({ fullPage: true, timeout: 10_000 });
      await testInfo.attach(label, { body, contentType: 'image/png' });
    }
  } catch {
    // Ignore if page/browser already closed during abort
  }
}

/** Runs a guest (unauthenticated) callback with guaranteed failure screenshot attachment before close. */
export async function withGuestPage<T>(
  browser: Browser,
  testInfo: TestInfo,
  fn: (page: Page, context: BrowserContext) => Promise<T>
): Promise<T> {
  const context = await browser.newContext(defaultContextOptions());
  const page = await context.newPage();
  try {
    return await fn(page, context);
  } catch (err) {
    await attachFailureScreenshot(page, testInfo, `guest-${testInfo.title.slice(0, 32)}`);
    throw err;
  } finally {
    await context.close();
  }
}

/** Runs a non-admin role callback with auto-healing session & guaranteed failure screenshot attachment. */
export async function withLiveRolePage<T>(
  browser: Browser,
  role: Exclude<UserRole, 'admin'>,
  probeRoute: string,
  mailpit: MailpitApi,
  testInfo: TestInfo,
  fn: (page: Page, context: BrowserContext, email: string) => Promise<T>
): Promise<T> {
  const { context, page, email } = await openLiveRoleContext(browser, role, probeRoute, mailpit);
  try {
    await page.goto(probeRoute, { waitUntil: 'domcontentloaded' });
    return await fn(page, context, email);
  } catch (err) {
    await attachFailureScreenshot(page, testInfo, `${role}-${testInfo.title.slice(0, 28)}`);
    throw err;
  } finally {
    await context.close();
  }
}

/** Runs an Admin callback with server session check & guaranteed failure screenshot attachment. */
export async function withAdminPage<T>(
  browser: Browser,
  testInfo: TestInfo,
  fn: (page: Page, context: BrowserContext) => Promise<T>
): Promise<T> {
  if (!isSavedAuthValid('admin')) {
    throw new Error('Admin session missing/expired. Run `npm run auth:admin` first.');
  }
  const { context, page } = await openRoleContext(browser, 'admin');
  try {
    await page.goto(STATIC_DATA.routes.adminHome, { waitUntil: 'domcontentloaded' });
    if (/\/login/i.test(page.url())) {
      throw new Error('Admin session expired server-side (&stale=1). Re-run `npm run auth:admin`.');
    }
    return await fn(page, context);
  } catch (err) {
    await attachFailureScreenshot(page, testInfo, `admin-${testInfo.title.slice(0, 28)}`);
    throw err;
  } finally {
    await context.close();
  }
}


/** Ensures a live, TOTP-backed Nodal Agency session exists (provisions one via live Partner + Admin if missing). */
export async function ensureLiveNodalAccount(
  browser: Browser,
  mailpit: MailpitApi
): Promise<string> {
  const cached = AccountStore.load().nodal?.email;
  if (cached && TotpStore.get('nodal', cached)) {
    const state = await ensureLiveRoleSession(browser, 'nodal', cached, STATIC_DATA.routes.agencyHome, mailpit).catch(
      () => 'missing' as const
    );
    if (state !== 'missing') return cached;
  }

  const runCode = buildRunCode();
  const agencyName = `Test Nodal Authority ${runCode}`;
  const agencyEmail = AccountStore.reserveUniqueEmail('test.nodal', 'testswayam.edu.in', Number(runCode));

  // Partner creates pending Nodal agency
  const partnerEmail = resolveReusableEmail('partner');
  await ensureLiveRoleSession(browser, 'partner', partnerEmail, STATIC_DATA.routes.partnerHome, mailpit);
  const { context: pCtx, page: pPage } = await openRoleContext(browser, 'partner');
  try {
    const partner = new PartnerPage(pPage);
    await partner.createNodalAgency({
      name: agencyName,
      scope: 'Prior learning assessment and industry credit verification.',
      email: agencyEmail,
      phone: '9876543210',
      contactName: 'Nodal Officer',
    });
  } finally {
    await pCtx.close();
  }

  // Admin 1-click activates Nodal agency
  const { context: aCtx, page: aPage } = await openRoleContext(browser, 'admin');
  try {
    const admin = new AdminPage(aPage);
    await admin.activateAgencyOneClick(agencyName);
  } finally {
    await aCtx.close();
  }

  // First Nodal login sets up 2FA & caches session + TOTP secret
  await ensureLiveRoleSession(browser, 'nodal', agencyEmail, STATIC_DATA.routes.agencyHome, mailpit);
  AccountStore.saveAccount('nodal', { email: agencyEmail, orgName: agencyName });
  return agencyEmail;
}
