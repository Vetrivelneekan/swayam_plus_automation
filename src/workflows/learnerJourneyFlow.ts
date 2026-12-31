import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { CourseApi } from '@api/CourseApi';
import { DomainApi } from '@api/DomainApi';
import { InternshipApi } from '@api/InternshipApi';
import { MailpitApi } from '@api/MailpitApi';
import { PartnerApi } from '@api/PartnerApi';
import { defaultContextOptions, ensureLiveRoleSession } from '@fixtures/auth.fixture';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { DashboardPage } from '@pages/DashboardPage';
import { HomePage } from '@pages/HomePage';
import { LoginPage } from '@pages/LoginPage';
import { buildLearnerIdentity } from '@data/factory';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { RunState } from '@utils/RunState';

const NGROK_HEADER = { 'ngrok-skip-browser-warning': '1' };

export interface LearnerSessionResult {
  runCode: string;
  email: string;
  fullName: string;
  stateName: string;
}

/**
 * Public HTTP health checks, Mailpit API check, unauthenticated Admin/Partner/Learner API 401/403 checks,
 * guest auth redirects on /dashboard, and /login invalid-email validation.
 */
export async function runApiAndGuestAuthGuards(
  browser: Browser,
  request: APIRequestContext
): Promise<void> {
  const domainApi = new DomainApi(request);
  const courseApi = new CourseApi(request);
  const partnerApi = new PartnerApi(request);
  const internshipApi = new InternshipApi(request);
  const mailpitApi = new MailpitApi(request);

  await test.step('1. Public routes & 3 ICC courses respond HTTP 200', async () => {
    expect((await domainApi.checkHome()).status(), 'GET /').toBe(200);
    expect((await domainApi.checkCatalog(Env.smokeSearchTerm)).status(), 'GET /catalog').toBe(200);
    expect((await domainApi.checkInternships()).status(), 'GET /internships').toBe(200);
    expect((await domainApi.checkLogin()).status(), 'GET /login').toBe(200);
    for (const slug of [
      'icc-action-dynamics',
      'icc-teams-achievements-and-records',
      'icc-player-performance-and-standings',
    ]) {
      expect((await courseApi.getPublicCoursePage(slug)).status(), slug).toBe(200);
    }
  });

  await test.step('2. Mailpit API & unauthenticated Admin/Partner/Learner API boundaries enforce 401/403', async () => {
    Env.assertMailpitConfigured();
    const msgs = await mailpitApi.listMessages(5);
    expect(Array.isArray(msgs)).toBe(true);

    expect([401, 403]).toContain((await courseApi.setCourseStatus('icc-action-dynamics', 'PUBLISHED')).status());
    expect([401, 403]).toContain((await internshipApi.approveListing('non-existent-id')).status());
    expect([401, 403]).toContain((await internshipApi.applyAsLearner({ listingId: 'test' })).status());
    expect([401, 403]).toContain(
      (await partnerApi.updateCourseEditPolicy('kt-demo-learning-partner-pvt-ltd', { curriculum: true })).status()
    );
  });

  await test.step('3. Unauthenticated guest visiting /dashboard redirects to /login & /login blocks malformed email', async () => {
    const guestCtx = await browser.newContext(defaultContextOptions());
    try {
      const page = await guestCtx.newPage();
      for (const protectedRoute of [STATIC_DATA.routes.dashboard, STATIC_DATA.routes.adminHome]) {
        await page.goto(protectedRoute, { waitUntil: 'domcontentloaded' });
        await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
      }

      const login = new LoginPage(page);
      await login.open();
      await login.submitEmail('not-a-valid-email');
      await login.expectInvalidEmailValidation();
    } finally {
      await guestCtx.close();
    }
  });
}

/**
 * Signs up a fresh Learner via Mailpit OTP -> verifies empty onboarding validations ->
 * fills full onboarding + DPDP consent -> verifies /dashboard & /dashboard/profile State/Email/2FA.
 */
export async function createOrReuseLearnerSession(
  browser: Browser,
  mailpit: MailpitApi,
  opts: { prefix?: string; forceFresh?: boolean } = {}
): Promise<{ context: import('@playwright/test').BrowserContext; page: Page; learner: LearnerSessionResult }> {
  const forceFresh = opts.forceFresh ?? Env.createNewLearner;
  const cachedEmail = AccountStore.load().learner?.email || Env.staticLearnerEmail;

  if (!forceFresh && cachedEmail) {
    const sessionState = await ensureLiveRoleSession(
      browser,
      'learner',
      cachedEmail,
      STATIC_DATA.routes.dashboard,
      mailpit
    );
    if (sessionState !== 'missing') {
      const ctx = await browser.newContext({
        ...defaultContextOptions(),
        storageState: STATIC_DATA.authFile('learner'),
      });
      const page = await ctx.newPage();
      RunState.recordAccount({ role: 'learner', email: cachedEmail, mode: 'static' });
      return {
        context: ctx,
        page,
        learner: { runCode: 'cached', email: cachedEmail, fullName: '', stateName: '' },
      };
    }
  }

  Env.assertMailpitConfigured();
  const { runCode, email: freshEmail, fullName, profile } = buildLearnerIdentity(opts.prefix ?? 'test.learner');
  const ctx = await browser.newContext(defaultContextOptions());
  const page = await ctx.newPage();

  const login = new LoginPage(page);
  const dashboard = new DashboardPage(page);

  await test.step(`Create brand-new Learner via Mailpit OTP (${freshEmail})`, async () => {
    await login.completeLoginWithMailpit(freshEmail, 'learner', mailpit);
    RunState.recordAccount({
      role: 'learner',
      email: freshEmail,
      mode: 'fresh',
      notes: 'Created via /login OTP + full onboarding',
    });
  });

  await test.step('Verify empty onboarding validations & complete full Learner profile + DPDP consent', async () => {
    if (await dashboard.isOnboardingScreen()) {
      await dashboard.expectOnboardingValidationOnEmptySubmit();
      await dashboard.fillLearnerOnboarding(profile);
    }
    await dashboard.openDashboard();
    await dashboard.openProfile();
    await expect(page.getByText(freshEmail).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(new RegExp(profile.state, 'i')).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/two-factor|security/i).first()).toBeVisible();
    await dashboard.openDashboard();
  });

  const learnerAuthPath = STATIC_DATA.authFile('learner');
  fs.mkdirSync(path.dirname(learnerAuthPath), { recursive: true });
  await ctx.storageState({ path: learnerAuthPath });
  AccountStore.saveAccount('learner', { email: freshEmail });

  return {
    context: ctx,
    page,
    learner: { runCode, email: freshEmail, fullName, stateName: profile.state },
  };
}

/**
 * Logs out cleanly (when menu is visible), wipes browser cookies/localStorage/sessionStorage
 * to clear cached partner/course entitlement state, and re-authenticates via Mailpit OTP.
 */
export async function resetLearnerSessionAndRelogin(
  context: import('@playwright/test').BrowserContext,
  page: Page,
  email: string,
  mailpit: MailpitApi
): Promise<void> {
  const avatarBtn = page.locator('header button[aria-haspopup]').last();
  if (await avatarBtn.isVisible().catch(() => false)) {
    await avatarBtn.click().catch(() => {});
    const outBtn = page
      .getByRole('menuitem', { name: /log ?out|sign out/i })
      .or(page.getByRole('button', { name: /log ?out|sign out/i }))
      .first();
    if (await outBtn.isVisible().catch(() => false)) {
      await Promise.all([
        page.waitForResponse((r) => /logout|signout/i.test(r.url()) && r.request().method() === 'POST', { timeout: 6_000 }).catch(() => null),
        outBtn.click().catch(() => {}),
      ]);
      await page.waitForTimeout(800);
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
  }

  await context.clearCookies();
  await page
    .evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        // Ignore storage errors if origin is not active
      }
      try {
        sessionStorage.clear();
      } catch {
        // Ignore storage errors if origin is not active
      }
    })
    .catch(() => {});
  await page.goto('about:blank').catch(() => {});

  const login = new LoginPage(page);
  await login.completeLoginWithMailpit(email, 'learner', mailpit);

  const learnerAuthPath = STATIC_DATA.authFile('learner');
  fs.mkdirSync(path.dirname(learnerAuthPath), { recursive: true });
  await context.storageState({ path: learnerAuthPath }).catch(() => {});
}

/**
 * Learner verifies Homepage -> searches /catalog + applies Free filter -> opens published Free course ->
 * completes 2-step native enrollment -> confirms in /dashboard -> returns to /courses/<slug>,
 * confirms NO duplicate enroll button and asserts Continue learning button IS visible & redirects to Partner LMS.
 */
export async function enrollLearnerInCourseTillContinueLearning(
  page: Page,
  targetCourse: { title: string; slug?: string }
): Promise<string> {
  const home = new HomePage(page);
  const catalog = new CatalogPage(page);
  const details = new CourseDetailsPage(page);
  const dashboard = new DashboardPage(page);

  await test.step('1. Open public homepage & verify header/footer navigation', async () => {
    await home.open();
    await home.expectCoreElementsVisible();
  });

  await test.step(`2. Poll /catalog for "${targetCourse.title}", filter Free & verify FREE badge`, async () => {
    await catalog.waitForPublishedCourse(targetCourse.title, targetCourse.slug);
    await catalog.filterFreeCourses();
    await catalog.openCourseByTitle(targetCourse.title, targetCourse.slug);
    await details.expectCourseTitle(new RegExp(targetCourse.title, 'i'));
    await details.expectFreeBadge();
  });

  let redirectUrl = '';
  await test.step('3. Enroll for Free -> verify in /dashboard -> assert Continue learning button & LMS redirect', async () => {
    const courseUrl = page.url();
    const mode = await details.clickPrimaryEnrollmentCta();
    if (mode === 'native') {
      await details.completeNativeFreeEnrollmentWizard();
      await dashboard.expectCourseInDashboard(targetCourse.title);
      await page.goto(
        targetCourse.slug ? `/courses/${encodeURIComponent(targetCourse.slug)}` : courseUrl,
        { waitUntil: 'domcontentloaded' }
      );
      await details.expectAlreadyEnrolledState();
    } else {
      await details.expectContinueLearningVisible();
    }

    redirectUrl = await details.clickContinueLearningAndVerifyRedirect(/^https?:\/\//i);
    RunState.recordEntity({
      kind: 'redirect',
      title: `${targetCourse.title} -> Partner LMS`,
      url: redirectUrl,
      status: 'CONTINUE LEARNING VERIFIED',
    });
  });

  return redirectUrl;
}

/**
 * Learner opens /dashboard/internships -> completes 3-step Turn on internships wizard (Headline, Work Type/City, Résumé PDF + Skill)
 * -> discovers published Internship on /internships -> verifies detail sections -> applies -> verifies 'Applied' in tracker.
 */
export async function optInInternshipsAndApply(
  page: Page,
  runId: string,
  targetListingTitle: string
): Promise<void> {
  const dashboard = new DashboardPage(page);
  const resumePdf = createSyntheticPdf(`test-learner-${runId}-resume.pdf`, 'Test Learner Resume Sample');

  await test.step('1. Complete 3-step "Turn on internships" profile wizard + Résumé PDF & verify persistence', async () => {
    await dashboard.completeInternshipProfileWizard(resumePdf);
  });

  await test.step(`2. Find live internship "${targetListingTitle}", apply & confirm "Applied" in /dashboard/internships`, async () => {
    await dashboard.applyToPublishedInternship(targetListingTitle);
    await dashboard.expectInternshipStatus(targetListingTitle, /applied|shortlisted|offered/i);
    RunState.recordEntity({
      kind: 'application',
      title: targetListingTitle,
      url: `${Env.baseUrl}${STATIC_DATA.routes.dashboardInternships}`,
      status: 'APPLIED',
    });
  });
}

/**
 * ICC Partner LMS & SWAYAM Plus SSO/Webhook verification checks.
 */
export async function runIccSsoIntegrationSuite(
  browser: Browser,
  request: APIRequestContext,
  learnerPage?: Page
): Promise<void> {
  const partnerLmsUrl = Env.partnerLmsUrl;

  await test.step('1. Verify Partner LMS /api/health, unsigned /webhooks/swayam (401) & legacy 302 redirect', async () => {
    const res = await request.get(`${partnerLmsUrl}/api/health`, { headers: NGROK_HEADER });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      ssoConfigured: boolean;
      m2mConfigured: boolean;
      webhookConfigured: boolean;
      counts?: { courses?: number; teams?: number };
    };
    expect(body.ok).toBe(true);
    expect(body.ssoConfigured).toBe(true);
    expect(body.m2mConfigured).toBe(true);
    expect(body.webhookConfigured).toBe(true);

    const wh = await request.post(`${partnerLmsUrl}/webhooks/swayam`, {
      headers: NGROK_HEADER,
      data: { event: 'ping', test: true },
    });
    expect(wh.status()).toBe(401);

    const redir = await request.get(`${partnerLmsUrl}/courses/ipl-action-dynamics`, {
      headers: NGROK_HEADER,
      maxRedirects: 0,
    });
    expect([301, 302]).toContain(redir.status());
  });

  await test.step('2. Verify Partner LMS /courses, /teams, /standings & masked /integrations + SWAYAM /catalog?q=ICC', async () => {
    const ctx = await browser.newContext({
      ...defaultContextOptions(),
      extraHTTPHeaders: NGROK_HEADER,
    });
    const page = await ctx.newPage();
    try {
      await page.goto(`${partnerLmsUrl}/courses`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('ICC Action Dynamics').first()).toBeVisible();
      await page.goto(`${partnerLmsUrl}/teams`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText(/placeholder/i).first()).toBeVisible();
      await page.goto(`${partnerLmsUrl}/standings`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText(/source/i).first()).toBeVisible();
      await page.goto(`${partnerLmsUrl}/integrations`, { waitUntil: 'domcontentloaded' });
      const text = (await page.textContent('body')) ?? '';
      expect(text).not.toMatch(/sps_[A-Za-z0-9_-]{10,}/);
      expect(text).not.toMatch(/whsec_[A-Za-z0-9_-]{12,}/);

      await page.goto(`${Env.baseUrl}/catalog?q=ICC`, { waitUntil: 'domcontentloaded' });
      for (const slug of [
        'icc-action-dynamics',
        'icc-teams-achievements-and-records',
        'icc-player-performance-and-standings',
      ]) {
        await expect(page.locator(`a[href*="/courses/${slug}"]`).first()).toBeVisible();
      }
    } finally {
      await ctx.close();
    }
  });

  if (learnerPage) {
    await test.step('3. Verify signed-in Learner ICC Action Dynamics "Continue learning" SSO launch', async () => {
      const catalog = new CatalogPage(learnerPage);
      const details = new CourseDetailsPage(learnerPage);
      await catalog.waitForPublishedPage(`${STATIC_DATA.routes.catalog}?q=ICC`, 'ICC Action Dynamics');
      await catalog.openCourseByTitle('ICC Action Dynamics');
      const iccUrl = learnerPage.url();
      const mode = await details.clickPrimaryEnrollmentCta();
      if (mode === 'native') {
        await details.completeNativeFreeEnrollmentWizard();
        await learnerPage.goto(iccUrl, { waitUntil: 'domcontentloaded' });
      }
      const redirected = await details.clickContinueLearningAndVerifyRedirect(
        new RegExp(partnerLmsUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      );
      RunState.recordEntity({
        kind: 'redirect',
        title: 'ICC Action Dynamics SSO Launch',
        url: redirected,
        status: 'SSO REDIRECT VERIFIED',
      });
    });
  }
}
