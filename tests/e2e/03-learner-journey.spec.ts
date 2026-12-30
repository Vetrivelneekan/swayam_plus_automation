import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import {
  createOrReuseLearnerSession,
  enrollLearnerInCourseTillContinueLearning,
  optInInternshipsAndApply,
  runApiAndGuestAuthGuards,
} from '@workflows/learnerJourneyFlow';

/**
 * Exclusive Learner Journey Endpoint (`npm run learner`):
 * Guest guards & invalid email check -> Fresh Learner OTP login + Onboarding validations & Profile ->
 * Search Catalog & Free filter -> Enroll in latest Partner-created Course till "Continue learning" & LMS Redirect ->
 * Switch to My Internships -> Turn on internships + Resume -> Apply to latest Employer-created Internship.
 */
test.describe.serial('E2E · Exclusive Learner Journey (Course Enroll + Internship Apply)', () => {
  let learnerSession: Awaited<ReturnType<typeof createOrReuseLearnerSession>>;

  test('[REQ-LRN-001] [CTC-PUB-001,CTC-PUB-009,CTC-AUTH-001,CTC-AUTH-003,CTC-AUTH-004,CTC-AUTH-005] @smoke Guest auth guards, Mailpit OTP login, Onboarding validations & Profile check', async ({
    browser,
    request,
  }) => {
    await runApiAndGuestAuthGuards(browser, request);
    const mailpit = new MailpitApi(request);
    learnerSession = await createOrReuseLearnerSession(browser, mailpit, {
      prefix: 'test.learner',
    });
    expect(learnerSession.learner.email).toBeTruthy();
  });

  test('[REQ-LRN-002] [CTC-CAT-001,CTC-CAT-005,CTC-LRN-009,CTC-LRN-011] @smoke Discover & enroll in Partner course -> verify Continue learning & Partner LMS redirect', async () => {
    const cachedCourse = AccountStore.load().lastCourse;
    const targetCourse = cachedCourse?.title
      ? { title: cachedCourse.title, slug: cachedCourse.slug }
      : { title: Env.smokeFreeCourseTitle };

    const redirectUrl = await enrollLearnerInCourseTillContinueLearning(learnerSession.page, targetCourse);
    expect(redirectUrl).toMatch(/^https?:\/\//i);
  });

  test('[REQ-LRN-003] [CTC-INT-028,CTC-INT-032,CTC-INT-033] @smoke Turn on internships (3-step wizard + Resume) & apply to Employer internship', async () => {
    try {
      const targetInternship = AccountStore.load().lastInternship?.title || Env.liveInternshipTitle;
      await optInInternshipsAndApply(learnerSession.page, learnerSession.learner.runCode, targetInternship);
    } finally {
      await learnerSession?.context?.close();
    }
  });
});
