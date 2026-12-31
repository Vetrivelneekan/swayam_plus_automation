import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { DashboardPage } from '@pages/DashboardPage';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import { RunState } from '@utils/RunState';
import {
  ensurePartnerAndPicReady,
  proposeApproveAndPublishPartnerCourse,
  type PartnerSessionInfo,
  type PublishedCourseInfo,
} from '@workflows/partnerCourseFlow';
import {
  createOrReuseLearnerSession,
  resetLearnerSessionAndRelogin,
} from '@workflows/learnerJourneyFlow';

/**
 * Exclusive Partner Journey Endpoint (`npm run partner`):
 * 1. Become Partner (/eoi -> Admin EOI -> DD -> MOU -> Onboard -> 2FA w/ Recovery Codes captured)
 * 2. Propose Course -> PIC -> Admin Forward -> 10-Tab Details -> Admin Publish
 * 3. Configure ₹100 Fee + 100% Discount Offer (Free) -> Admin Send to PIC -> PIC Accept -> Admin Release
 * 4. Learner sees Go to course + ₹100/100% Free Offer -> Admin enables In-portal enrollment ->
 *    Refresh Course converts CTA to Registration Form -> Register (₹100 − ₹100 = ₹0) ->
 *    Continue learning -> Click & Verify Launch.
 */
test.describe.serial('E2E · Exclusive Partner -> Course -> ₹100/100% Offer -> In-Portal -> Continue Learning', () => {
  let partnerInfo: PartnerSessionInfo;
  let publishedCourse: PublishedCourseInfo;
  const offerName = 'Launch 100% Scholarship';

  test('[REQ-PTR-001] [CTC-PDD-001,CTC-PDD-002,CTC-PDD-012,CTC-PDD-013,CTC-PDD-015,CTC-AUTH-011,CTC-AUTH-018] @smoke Become Partner (/eoi -> DD -> MOU -> Onboard -> 2FA) & prepare PIC reviewer', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    partnerInfo = await ensurePartnerAndPicReady(browser, mailpit);
    expect(partnerInfo.partnerSlug).toBeTruthy();
  });

  test('[REQ-PTR-002] [CTC-CRS-001,CTC-CRS-005,CTC-CRS-006,CTC-CRS-010,CTC-CRS-011,CTC-CRS-020,CTC-CRS-022,CTC-CRS-023,CTC-CRS-024,CTC-CRS-025,CTC-CRS-026,CTC-CRS-027,CTC-CRS-028,CTC-CRS-029,CTC-NAPIC-010] @smoke Propose Free course -> PIC & Admin approvals -> Schedule & Publish live', async ({
    browser,
  }) => {
    publishedCourse = await proposeApproveAndPublishPartnerCourse(browser, partnerInfo);
    expect(publishedCourse.slug).toBeTruthy();
  });

  test('[REQ-PTR-003] [CTC-CRS-013,CTC-CRS-014,CTC-CRS-015,CTC-CRS-035,CTC-CRS-038,CTC-NAPIC-001,CTC-NAPIC-003,CTC-NAPIC-005,CTC-NAPIC-006,CTC-NAPIC-012] @smoke Partner sets ₹100 Fee + 100% Discount Offer (Free) -> Admin & PIC release live', async ({
    browser,
  }) => {
    const partnerCtx = await openRoleContext(browser, 'partner');
    const adminCtx = await openRoleContext(browser, 'admin');
    const picCtx = await openRoleContext(browser, 'pic');
    const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

    try {
      expect(partnerCtx.hasSavedAuth, 'Partner auth must be active').toBe(true);
      expect(adminCtx.hasSavedAuth, 'Admin auth must be active').toBe(true);
      expect(picCtx.hasSavedAuth, 'PIC auth must be active').toBe(true);

      const partner = new PartnerPage(partnerCtx.page);
      const admin = new AdminPage(adminCtx.page);
      const pic = new PicPage(picCtx.page);

      await test.step('1. Partner sets Course fee ₹100 + 100% Discount Offer & submits changes', async () => {
        await partner.submitFeeAndOfferChangeRequest(publishedCourse.slug, {
          priceInr: 100,
          offerName,
          discountPercent: 100,
          startsOn: todayIst,
          endsOn: '2027-06-30',
        });
      });

      await test.step('2. Admin sends Fee/Offer change request to PIC -> PIC accepts -> Admin releases', async () => {
        await admin.sendCourseChangeToPic(publishedCourse.proposal.title, partnerInfo.picEmail || undefined);
        await pic.acceptCourseChangeVerdict(publishedCourse.proposal.title);
        await admin.releaseCourseChangeRequest(publishedCourse.proposal.title);
      });
    } finally {
      await partnerCtx.context.close();
      await adminCtx.context.close();
      await picCtx.context.close();
    }
  });

  test('[REQ-PTR-004] [CTC-CRS-053,CTC-LRN-001,CTC-LRN-011,CTC-LMS-030] @smoke Learner sees Go to course + 100% Offer -> Admin enables In-portal enrollment -> Refresh shows Registration Form -> Register (₹0) -> Continue learning', async ({
    browser,
    request,
  }) => {
    test.setTimeout(540_000);
    const mailpit = new MailpitApi(request);
    const { context, page, learner } = await createOrReuseLearnerSession(browser, mailpit, {
      prefix: 'test.partner.learner',
    });
    const catalog = new CatalogPage(page);
    const details = new CourseDetailsPage(page);
    const dashboard = new DashboardPage(page);
    const courseRoute = `/courses/${encodeURIComponent(publishedCourse.slug)}`;

    try {
      await test.step('1. Verify ₹100 with 100% Offer shows Free & initial Go to course CTA before In-portal enrollment', async () => {
        await catalog.waitForPublishedCourse(publishedCourse.proposal.title, publishedCourse.slug);
        await catalog.filterFreeCourses();
        await catalog.openCourseByTitle(publishedCourse.proposal.title, publishedCourse.slug);
        await details.waitForPublishedPage(`${courseRoute}?v=${Date.now()}`, /₹100/i);
        await details.expectCourseTitle(new RegExp(publishedCourse.proposal.title, 'i'));
        await expect(page.locator('main')).toContainText(/₹100/i, { timeout: 15_000 });
        await expect(page.locator('main')).toContainText(/100% off|Launch 100% Scholarship/i, { timeout: 15_000 });
        await details.expectFreeBadge();
        await details.expectContinueLearningVisible();
      });

      await test.step('2. Admin enables In-portal enrollment switch on Partner Config', async () => {
        const adminCtx = await openRoleContext(browser, 'admin');
        try {
          expect(adminCtx.hasSavedAuth, 'Admin auth must be active').toBe(true);
          const admin = new AdminPage(adminCtx.page);
          await admin.setInPortalEnrollment(partnerInfo.partnerSlug, true);
        } finally {
          await adminCtx.context.close();
        }
      });

      await test.step('3. Refresh / reset session every 30s (up to 5m) -> verify CTA converts into Register Now button', async () => {
        await details.waitForInPortalRegistrationCta(courseRoute, {
          intervalMs: 30_000,
          timeoutMs: 300_000,
          resetSessionAndRelogin: () => resetLearnerSessionAndRelogin(context, page, learner.email, mailpit),
        });
      });

      await test.step('4. Register via Registration Form (₹100 − 100% = ₹0) -> verify Continue learning CTA & click to launch', async () => {
        const mode = await details.clickPrimaryEnrollmentCta();
        expect(mode, 'Course must open native Registration Form after In-portal enrollment is enabled').toBe('native');
        await details.completeNativeFreeEnrollmentWizard();
        await dashboard.expectCourseInDashboard(publishedCourse.proposal.title);

        await details.openWithCacheBust(courseRoute);
        await details.expectAlreadyEnrolledState();

        const redirectUrl = await details.clickContinueLearningAndVerifyRedirect(/^https?:\/\//i);
        expect(redirectUrl).toMatch(/^https?:\/\//i);
        RunState.recordEntity({
          kind: 'redirect',
          title: `${publishedCourse.proposal.title} (₹100 -> 100% Offer Free -> In-Portal -> Continue learning)`,
          url: redirectUrl,
          status: 'OFFER + IN-PORTAL + CONTINUE LEARNING VERIFIED',
        });
      });
    } finally {
      await context.close();
    }
  });
});
