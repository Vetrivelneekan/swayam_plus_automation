import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import {
  ensureEmployerReady,
  createAndPublishEmployerInternship,
  shortlistRevealContactAndOffer,
  type EmployerSessionInfo,
  type PublishedInternshipInfo,
} from '@workflows/employerInternshipFlow';
import {
  ensurePartnerAndPicReady,
  proposeApproveAndPublishPartnerCourse,
  type PartnerSessionInfo,
  type PublishedCourseInfo,
} from '@workflows/partnerCourseFlow';
import {
  createOrReuseLearnerSession,
  enrollLearnerInCourseTillContinueLearning,
  optInInternshipsAndApply,
  runApiAndGuestAuthGuards,
  runIccSsoIntegrationSuite,
} from '@workflows/learnerJourneyFlow';

/**
 * Overall Master E2E Endpoint (`npm run e2e`):
 * 1. API Health, Auth Boundaries & Guest Guards
 * 2. Fresh Partner Creation (/eoi -> DD -> MOU -> Onboard -> 2FA) -> Course Proposal -> PIC -> Admin -> Publish
 * 3. Fresh Employer Creation (/eoi/employer -> Admin Onboard -> 2FA) -> Internship Listing -> Admin Publish
 * 4. One Fresh Learner Signup & Onboarding -> Enrolls in Created Partner Course till Continue learning (+ ICC SSO)
 * 5. Same Learner Turns on Internships -> Applies to Created Employer Internship -> Shortlisted -> Show Contact -> Offered
 */
test.describe.serial('SWAYAM Plus · Overall End-to-End Platform Cycle', () => {
  let partnerInfo: PartnerSessionInfo;
  let publishedCourse: PublishedCourseInfo;
  let employerInfo: EmployerSessionInfo;
  let publishedInternship: PublishedInternshipInfo;
  let learnerSession: Awaited<ReturnType<typeof createOrReuseLearnerSession>>;

  test('[REQ-E2E-001] Public routes, Mailpit, unauthenticated API boundaries & guest auth guards', async ({
    browser,
    request,
  }) => {
    await runApiAndGuestAuthGuards(browser, request);
  });

  test('[REQ-E2E-002] Fresh Partner onboarding -> Course proposal -> PIC -> Admin -> Schedule & Publish', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    partnerInfo = await ensurePartnerAndPicReady(browser, mailpit);
    publishedCourse = await proposeApproveAndPublishPartnerCourse(browser, partnerInfo);
    expect(publishedCourse.slug).toBeTruthy();
  });

  test('[REQ-E2E-003] Fresh Employer onboarding -> Internship listing -> Admin Approve & Publish live', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    employerInfo = await ensureEmployerReady(browser, mailpit);
    publishedInternship = await createAndPublishEmployerInternship(browser, mailpit, employerInfo);
    expect(publishedInternship.listing.title).toBeTruthy();
  });

  test('[REQ-E2E-004] Unified Learner signs up, enrolls in Partner course -> Continue learning & ICC SSO', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    learnerSession = await createOrReuseLearnerSession(browser, mailpit, {
      prefix: 'test.e2e.learner',
    });

    const redirectUrl = await enrollLearnerInCourseTillContinueLearning(learnerSession.page, {
      title: publishedCourse.proposal.title,
      slug: publishedCourse.slug,
    });
    expect(redirectUrl).toMatch(/^https?:\/\//i);

    await runIccSsoIntegrationSuite(browser, request, learnerSession.page);
  });

  test('[REQ-E2E-005] Same Learner applies to Employer internship -> PII Mask -> Shortlist -> Reveal Contact -> Offered', async ({
    browser,
  }) => {
    try {
      await optInInternshipsAndApply(
        learnerSession.page,
        employerInfo.runId,
        publishedInternship.listing.title
      );
      await shortlistRevealContactAndOffer(
        browser,
        learnerSession.page,
        publishedInternship.listing.title,
        learnerSession.learner.fullName,
        learnerSession.learner.email
      );
    } finally {
      await learnerSession?.context?.close();
    }
  });
});
