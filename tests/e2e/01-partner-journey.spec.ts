import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import {
  ensurePartnerAndPicReady,
  proposeApproveAndPublishPartnerCourse,
  type PartnerSessionInfo,
  type PublishedCourseInfo,
} from '@workflows/partnerCourseFlow';
import {
  createOrReuseLearnerSession,
  enrollLearnerInCourseTillContinueLearning,
} from '@workflows/learnerJourneyFlow';

/**
 * Exclusive Partner Journey Endpoint (`npm run partner`):
 * Become Partner (/eoi -> Admin EOI approve -> 5-step DD -> Admin MOU + Onboard -> 2FA) ->
 * Propose Free Course -> Admin Send to PIC -> PIC Accept -> Admin Forward -> 10-Tab Details ->
 * Admin Approve, Schedule & Publish -> Fresh Learner Enrolls till "Continue learning" & LMS Redirect.
 */
test.describe.serial('E2E · Exclusive Partner -> Course -> Learner Enroll -> Continue Learning', () => {
  let partnerInfo: PartnerSessionInfo;
  let publishedCourse: PublishedCourseInfo;

  test('[REQ-PTR-001] Become Partner (/eoi -> DD -> MOU -> Onboard -> 2FA) & prepare PIC reviewer', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    partnerInfo = await ensurePartnerAndPicReady(browser, mailpit);
    expect(partnerInfo.partnerSlug).toBeTruthy();
  });

  test('[REQ-PTR-002] Propose Free course -> PIC & Admin approvals -> Schedule & Publish live', async ({
    browser,
  }) => {
    publishedCourse = await proposeApproveAndPublishPartnerCourse(browser, partnerInfo);
    expect(publishedCourse.slug).toBeTruthy();
  });

  test('[REQ-PTR-003] Fresh Learner OTP login, Free filter, Enroll & Continue learning button verification', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const { context, page } = await createOrReuseLearnerSession(browser, mailpit, {
      prefix: 'test.partner.learner',
    });
    try {
      const redirectUrl = await enrollLearnerInCourseTillContinueLearning(page, {
        title: publishedCourse.proposal.title,
        slug: publishedCourse.slug,
      });
      expect(redirectUrl).toMatch(/^https?:\/\//i);
    } finally {
      await context.close();
    }
  });
});
