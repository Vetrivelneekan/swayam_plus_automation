import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import {
  createAndPublishEmployerInternship,
  ensureEmployerReady,
  shortlistRevealContactAndOffer,
  type EmployerSessionInfo,
  type PublishedInternshipInfo,
} from '@workflows/employerInternshipFlow';
import {
  createOrReuseLearnerSession,
  optInInternshipsAndApply,
} from '@workflows/learnerJourneyFlow';

/**
 * Exclusive Employer Journey Endpoint (`npm run employer`):
 * Become Employer (/eoi/employer w/ email & CIN checks + 4 statutory PDFs -> Admin Approve & Onboard -> 2FA) ->
 * Create 5-section Internship Listing -> Admin Approve & Publish + Mailpit live notification ->
 * Fresh Learner Turn-on-Internships + Resume + Apply -> Employer Pre-Shortlist PII Mask ->
 * Shortlist -> Show Contact (Email + Phone) -> Offered -> Learner Dashboard Timeline Sync.
 */
test.describe.serial('E2E · Exclusive Employer -> Internship -> Learner Apply -> Shortlist & Offer', () => {
  let employerInfo: EmployerSessionInfo;
  let publishedInternship: PublishedInternshipInfo;

  test('[REQ-EMP-001] Become Employer (/eoi/employer 4 PDFs -> Admin Onboard -> Talent Search -> 2FA)', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    employerInfo = await ensureEmployerReady(browser, mailpit);
    expect(employerInfo.employerSlug).toBeTruthy();
  });

  test('[REQ-EMP-002] Create 5-section Internship listing -> Admin Approve & Publish live', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    publishedInternship = await createAndPublishEmployerInternship(browser, mailpit, employerInfo);
    expect(publishedInternship.listing.title).toBeTruthy();
  });

  test('[REQ-EMP-003] Fresh Learner turns on internships & applies -> Employer Shortlists, Reveals Contact & Offers', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const { context, page, learner } = await createOrReuseLearnerSession(browser, mailpit, {
      prefix: 'test.employer.learner',
    });
    try {
      await optInInternshipsAndApply(page, employerInfo.runId, publishedInternship.listing.title);
      await shortlistRevealContactAndOffer(
        browser,
        page,
        publishedInternship.listing.title,
        learner.fullName,
        learner.email
      );
    } finally {
      await context.close();
    }
  });
});
