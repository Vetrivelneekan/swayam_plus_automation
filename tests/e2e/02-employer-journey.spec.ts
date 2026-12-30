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

  test('[REQ-EMP-001] [CTC-INT-001,CTC-INT-003,CTC-INT-005,CTC-INT-009,CTC-INT-012,CTC-INT-017,CTC-INT-048,CTC-AUTH-012,CTC-AUTH-018,CTC-PUB-006] @smoke Become Employer (/eoi/employer 4 PDFs -> Admin Onboard -> Talent Search -> 2FA)', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    employerInfo = await ensureEmployerReady(browser, mailpit);
    expect(employerInfo.employerSlug).toBeTruthy();
  });

  test('[REQ-EMP-002] [CTC-INT-014,CTC-INT-042,CTC-INT-033] @smoke Create 5-section Internship listing -> Admin Approve & Publish live', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    publishedInternship = await createAndPublishEmployerInternship(browser, mailpit, employerInfo);
    expect(publishedInternship.listing.title).toBeTruthy();
  });

  test('[REQ-EMP-003] [CTC-INT-028,CTC-INT-032,CTC-INT-039,CTC-INT-043,CTC-INT-047,CTC-INT-057] @smoke Fresh Learner turns on internships & applies -> Employer Shortlists, Reveals Contact & Offers', async ({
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
