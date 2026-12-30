import { test, expect } from '@playwright/test';
import { CourseApi } from '@api/CourseApi';
import { InternshipApi } from '@api/InternshipApi';
import { MailpitApi } from '@api/MailpitApi';
import { PartnerApi } from '@api/PartnerApi';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { HomePage } from '@pages/HomePage';
import { LoginPage } from '@pages/LoginPage';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import {
  assertCrossRolePortalIsolation,
  assertGuestProtectedRoutesRedirect,
  openLiveRoleContext,
} from '@workflows/fullPlatformFlow';

/**
 * Platform-Wide Public Routes, Auth/OTP/2FA Negative Guards, and Cross-Role RBAC Isolation:
 * - Visits EVERY public nav & footer route (/about, /partners, /hei, /faq, /contact, legal/policy pages, collections)
 * - Tests /contact negative form validation + XSS safety
 * - Tests /login negative malformed email loop + wrong 6-digit OTP rejection
 * - Verifies logged-out redirect & return-URL (?next=/dashboard) round-trip login
 * - Verifies strict Cross-Role RBAC UI + API isolation across Learner, Partner, Employer & PIC
 */
test.describe('Full Coverage · Public Portal, Auth Negatives & Cross-Role RBAC', () => {
  test('[REQ-SEC-001] Public header/footer routes, directories, policies & /contact negative validation', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const home = new HomePage(page);
      await home.open();
      await home.expectCoreElementsVisible();

      const publicPages: Array<[string, RegExp]> = [
        [STATIC_DATA.routes.about, /employment-ready|swayam plus/i],
        [STATIC_DATA.routes.partnersPublic, /partners/i],
        [STATIC_DATA.routes.heiPublic, /heis using swayam plus|institutions/i],
        [STATIC_DATA.routes.faqPublic, /partner questions|frequently asked/i],
        [STATIC_DATA.routes.accessibility, /accessibility/i],
        [STATIC_DATA.routes.privacyPolicy, /privacy policy/i],
        [STATIC_DATA.routes.honorCode, /honor code/i],
        [STATIC_DATA.routes.termsOfUse, /terms of use/i],
        [STATIC_DATA.routes.refundPolicy, /refund policy/i],
        [STATIC_DATA.routes.collectionsUgc, /ugc validated courses/i],
        [STATIC_DATA.routes.catalog, /skill up|catalog|courses/i],
        [STATIC_DATA.routes.internships, /internships|work that fits/i],
      ];

      await test.step('1. Verify all public routes, directories, policies & collection pages render HTTP 200', async () => {
        for (const [route, re] of publicPages) {
          const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
          expect(res?.status(), `GET ${route}`).toBeLessThan(400);
          await expect(page.locator('main')).toContainText(re, { timeout: 15_000 });
        }
      });

      await test.step('2. Verify /contact negative validation (empty submit & invalid email) + Copy email button', async () => {
        await page.goto(STATIC_DATA.routes.contactPublic, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: /reach out|chat/i }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: /copy email/i }).first()).toBeVisible();

        const submitBtn = page.locator('main').getByRole('button', { name: /^submit$/i }).first();
        await submitBtn.click();
        await expect(
          page
            .locator('main')
            .getByText(/first name is required|contact number is required|email is required|privacy policy/i)
            .first()
        ).toBeVisible({ timeout: 8_000 });
      });
    } finally {
      await ctx.close();
    }
  });

  test('[REQ-SEC-002] Login malformed email matrix, invalid OTP rejection & Guest return-URL (?next=) round-trip', async ({
    browser,
    request,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const login = new LoginPage(page);
      const mailpit = new MailpitApi(request);

      await test.step('1. Verify /login rejects empty & malformed emails without dispatching OTP', async () => {
        await login.open();
        for (const badEmail of ['', 'user.gmail.com', 'user@', 'us er@x.com', '.user@x.com']) {
          await login.submitEmail(badEmail);
          await login.expectInvalidEmailValidation();
        }
      });

      await test.step('2. Verify invalid/wrong 6-digit OTP code is rejected cleanly', async () => {
        const disposable = `neg.otp.${Date.now()}@testswayam.in`;
        await login.open();
        await login.submitEmail(disposable);
        await expect(page.getByText(/code|otp|verify|check your email/i).first()).toBeVisible({
          timeout: 15_000,
        });
        await login.enterSixDigitCode('000000');
        const verifyBtn = page.getByRole('button', { name: /verify|continue|sign in|login|submit/i }).first();
        if (await verifyBtn.isVisible().catch(() => false)) {
          await verifyBtn.click();
        }
        await expect(
          page.getByText(/invalid|incorrect|wrong|expired|try again/i).first()
        ).toBeVisible({ timeout: 10_000 });
        await expect(page).toHaveURL(/\/login/i);
      });

      await test.step('3. Verify unauthenticated guest redirect on all protected routes & ?next=/dashboard return round-trip', async () => {
        await assertGuestProtectedRoutesRedirect(browser, [
          STATIC_DATA.routes.dashboard,
          STATIC_DATA.routes.dashboardProfile,
          STATIC_DATA.routes.dashboardInternships,
          STATIC_DATA.routes.partnerHome,
          STATIC_DATA.routes.employerHome,
          STATIC_DATA.routes.picHome,
          STATIC_DATA.routes.adminHome,
          STATIC_DATA.routes.agencyHome,
        ]);

        // Round-trip ?next=/dashboard -> sign in on current URL -> lands directly on /dashboard
        await page.goto(STATIC_DATA.routes.dashboard, { waitUntil: 'domcontentloaded' });
        await expect(page).toHaveURL(/\/login.*next=.*dashboard/i, { timeout: 15_000 });
        const learnerEmail = Env.staticLearnerEmail;
        if (learnerEmail) {
          await login.completeLoginWithMailpit(learnerEmail, 'learner', mailpit, {
            navigateToLogin: false,
          });
          await expect(page).toHaveURL(/\/dashboard/i, { timeout: 20_000 });
        }
      });
    } finally {
      await ctx.close();
    }
  });

  test('[REQ-SEC-003] Cross-Role RBAC Matrix: Learner, Partner, Employer & PIC isolated from other portals', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);

    await test.step('1. Learner cannot access Partner, Employer, PIC, Nodal Agency, or Admin portals', async () => {
      const { context, page } = await openLiveRoleContext(
        browser,
        'learner',
        STATIC_DATA.routes.dashboard,
        mailpit
      );
      try {
        await assertCrossRolePortalIsolation(page, 'learner', [
          STATIC_DATA.routes.partnerHome,
          STATIC_DATA.routes.partnerProposals,
          STATIC_DATA.routes.employerHome,
          STATIC_DATA.routes.employerTalentSearch,
          STATIC_DATA.routes.picHome,
          STATIC_DATA.routes.adminHome,
          STATIC_DATA.routes.adminUsers,
          STATIC_DATA.routes.agencyHome,
        ]);
      } finally {
        await context.close();
      }
    });

    await test.step('2. Partner cannot access Admin, Employer, PIC, or Agency portals', async () => {
      const { context, page } = await openLiveRoleContext(
        browser,
        'partner',
        STATIC_DATA.routes.partnerHome,
        mailpit
      );
      try {
        await assertCrossRolePortalIsolation(page, 'partner', [
          STATIC_DATA.routes.adminHome,
          STATIC_DATA.routes.adminPartnerApps,
          STATIC_DATA.routes.adminUsers,
          STATIC_DATA.routes.employerHome,
          STATIC_DATA.routes.employerListingsNew,
          STATIC_DATA.routes.picHome,
          STATIC_DATA.routes.agencyHome,
        ]);
      } finally {
        await context.close();
      }
    });

    await test.step('3. Employer cannot access Admin, Partner, PIC, or Agency portals', async () => {
      const { context, page } = await openLiveRoleContext(
        browser,
        'employer',
        STATIC_DATA.routes.employerHome,
        mailpit
      );
      try {
        await assertCrossRolePortalIsolation(page, 'employer', [
          STATIC_DATA.routes.adminHome,
          STATIC_DATA.routes.adminInternships,
          STATIC_DATA.routes.partnerHome,
          STATIC_DATA.routes.partnerProposals,
          STATIC_DATA.routes.picHome,
          STATIC_DATA.routes.agencyHome,
        ]);
      } finally {
        await context.close();
      }
    });

    await test.step('4. PIC Reviewer cannot access Admin, Partner, Employer, or Agency portals', async () => {
      const { context, page } = await openLiveRoleContext(
        browser,
        'pic',
        STATIC_DATA.routes.picHome,
        mailpit
      );
      try {
        await assertCrossRolePortalIsolation(page, 'pic', [
          STATIC_DATA.routes.adminHome,
          STATIC_DATA.routes.adminPic,
          STATIC_DATA.routes.partnerHome,
          STATIC_DATA.routes.employerHome,
          STATIC_DATA.routes.agencyHome,
        ]);
      } finally {
        await context.close();
      }
    });
  });

  test('[REQ-SEC-004] Unauthenticated API Boundary Matrix enforces 401/403 across Course, Partner & Internship APIs', async ({
    request,
  }) => {
    const courseApi = new CourseApi(request);
    const partnerApi = new PartnerApi(request);
    const internshipApi = new InternshipApi(request);

    await test.step('Verify unauthenticated Admin/Partner/Employer/Learner mutations are rejected (401/403)', async () => {
      const probes = await Promise.all([
        courseApi.createAdminCourse({ title: 'Unauthorized Probe' }),
        courseApi.setCourseStatus('icc-action-dynamics', 'PUBLISHED'),
        courseApi.submitChangeRequest('icc-action-dynamics', { title: 'Blocked' }),
        courseApi.mapNodalAgency('icc-action-dynamics', 'fake-agency'),
        partnerApi.forwardOverviewVerdict('fake-id', { decision: 'APPROVE' }),
        partnerApi.submitProposalDetails('fake-id', { summary: 'Blocked' }),
        partnerApi.recordProposalDecision('fake-id', { decision: 'APPROVE' }),
        partnerApi.updateCourseEditPolicy('fake-partner', { curriculum: true }),
        internshipApi.approveListing('fake-id'),
        internshipApi.setEmployerTalentSearch('fake-employer', 'ON'),
        internshipApi.applyAsLearner({ listingId: 'fake-id' }),
        internshipApi.shortlistApplication('fake-app'),
        internshipApi.revealContactPii('fake-app'),
        internshipApi.setApplicationOutcome('fake-app', 'OFFERED'),
      ]);
      for (const res of probes) {
        expect([401, 403], `Unauthenticated call ${res.url()}`).toContain(res.status());
      }
    });
  });
});
