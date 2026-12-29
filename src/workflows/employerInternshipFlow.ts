import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Browser } from '@playwright/test';
import type { MailpitApi } from '@api/MailpitApi';
import type { InternshipListingData } from '@models/types';
import { defaultContextOptions, ensureLiveRoleSession, openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { DashboardPage } from '@pages/DashboardPage';
import { EmployerPage } from '@pages/EmployerPage';
import { LoginPage } from '@pages/LoginPage';
import { buildEmployerIdentity, buildInternshipListing, buildRunCode } from '@data/factory';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { RunState } from '@utils/RunState';
import { assertAdminAuthReady } from './partnerCourseFlow';

export interface EmployerSessionInfo {
  runId: string;
  orgName: string;
  employerEmail: string;
  employerSlug: string;
}

export interface PublishedInternshipInfo {
  listing: InternshipListingData;
  employerSlug: string;
}

/**
 * Creates a brand-new Employer via 4-step /eoi/employer (including gmail domain & CIN rules + 4 PDFs)
 * -> Mailpit ack -> Admin Approve & Onboard (no MOU) + Talent Search On ->
 * First-login Employer Mailpit OTP + auto 2FA TOTP setup, OR reuses saved session when requested.
 */
export async function ensureEmployerReady(
  browser: Browser,
  mailpit: MailpitApi,
  forceCreateEmployer = Env.createNewEmployer
): Promise<EmployerSessionInfo> {
  assertAdminAuthReady();

  const cached = AccountStore.load();
  let runId = buildRunCode();
  let orgName = cached.employer?.orgName || `Test Employer Default ${runId} Pvt Ltd`;
  let employerEmail = '';
  let employerSlug = '';

  if (!forceCreateEmployer) {
    employerEmail = cached.employer?.email || Env.staticEmployerEmail;
    employerSlug = cached.employer?.slug || Env.staticEmployerSlug;

    const sessionState = await ensureLiveRoleSession(
      browser,
      'employer',
      employerEmail,
      STATIC_DATA.routes.employerHome,
      mailpit
    );
    if (sessionState !== 'missing') {
      await test.step(
        `Reuse Employer session (${Env.maskEmail(employerEmail) || 'employer.json'})`,
        async () => {
          expect(['reused', 'refreshed']).toContain(sessionState);
        }
      );
      RunState.recordAccount({
        role: 'employer',
        email: employerEmail || 'saved-employer-session',
        mode: 'static',
        slug: employerSlug,
        notes: 'Reused saved Employer session',
      });
      return { runId, orgName, employerEmail, employerSlug };
    }
    forceCreateEmployer = true;
  }

  Env.assertMailpitConfigured();
  const empIdentity = buildEmployerIdentity();
  runId = empIdentity.runCode;
  orgName = empIdentity.orgName;
  employerEmail = empIdentity.corporateEmail;
  const startedAt = new Date().toISOString();

  const pdfs = {
    incorporation: createSyntheticPdf(`test-employer-${runId}-inc.pdf`, `Incorporation Certificate - ${orgName}`),
    panCard: createSyntheticPdf(`test-employer-${runId}-pan.pdf`, `Corporate PAN - ${orgName}`),
    gstOrTax: createSyntheticPdf(`test-employer-${runId}-tan.pdf`, `Corporate TAN - ${orgName}`),
    financial: createSyntheticPdf(`test-employer-${runId}-fin.pdf`, `Financial Statement - ${orgName}`),
  };

  const ctx = await browser.newContext(defaultContextOptions());
  const page = await ctx.newPage();
  try {
    const employerPage = new EmployerPage(page);

    await test.step(`1. Submit 4-step Employer EOI (/eoi/employer) with public-email & CIN rules + 4 PDFs for "${orgName}"`, async () => {
      await employerPage.submitEmployerEoi4Steps(
        {
          orgName: empIdentity.orgName,
          corporateEmail: empIdentity.corporateEmail,
          phone: empIdentity.phone,
          website: empIdentity.website,
          description: empIdentity.description,
          cin: empIdentity.cin,
          pan: empIdentity.pan,
          tan: empIdentity.tan,
          contactName: empIdentity.contactName,
          designation: empIdentity.designation,
        },
        pdfs,
        true
      );
      const eoiMail = await mailpit.waitForMessage(employerEmail, {
        subjectIncludes: 'offer internships',
        afterIso: startedAt,
      });
      expect(eoiMail.Subject.toLowerCase()).toContain('internship');
    });

    await test.step('2. Admin approves & onboards Employer (no MOU) + enables Talent Search', async () => {
      const { context: admCtx, page: admPage } = await openRoleContext(browser, 'admin');
      try {
        const admin = new AdminPage(admPage);
        employerSlug = await admin.approveAndOnboardEmployer(orgName);
        await admin.setEmployerTalentSearch(employerSlug, 'On').catch(() => {});
      } finally {
        await admCtx.close();
      }
    });

    await test.step('3. First-time Employer login (Mailpit OTP + auto-captured 2FA) & save session', async () => {
      const login = new LoginPage(page);
      await login.completeLoginWithMailpit(employerEmail, 'employer', mailpit);
      const empAuthPath = STATIC_DATA.authFile('employer');
      fs.mkdirSync(path.dirname(empAuthPath), { recursive: true });
      await ctx.storageState({ path: empAuthPath });

      AccountStore.saveAccount('employer', { email: employerEmail, orgName, slug: employerSlug });
      RunState.recordAccount({
        role: 'employer',
        email: employerEmail,
        mode: 'fresh',
        slug: employerSlug,
        notes: `Fresh org: ${orgName}`,
      });
    });
  } finally {
    await ctx.close();
  }

  return { runId, orgName, employerEmail, employerSlug };
}

/**
 * Employer creates & submits 5-section Internship Listing -> Admin verifies Review queue & publishes
 * -> verifies listing is hidden before approval & Mailpit "Your internship is live" email.
 */
export async function createAndPublishEmployerInternship(
  browser: Browser,
  mailpit: MailpitApi,
  empInfo: EmployerSessionInfo
): Promise<PublishedInternshipInfo> {
  const listing = buildInternshipListing();
  const empCtx = await openRoleContext(browser, 'employer');
  const adminCtx = await openRoleContext(browser, 'admin');
  const guestCtx = await browser.newContext(defaultContextOptions());
  const guestPage = await guestCtx.newPage();

  try {
    expect(empCtx.hasSavedAuth, 'Employer auth must be active').toBe(true);
    expect(adminCtx.hasSavedAuth, 'Admin auth must be active').toBe(true);

    const employer = new EmployerPage(empCtx.page);
    const admin = new AdminPage(adminCtx.page);
    const beforePublish = new Date().toISOString();

    await test.step(`1. Employer portal views & submit 5-section listing "${listing.title}"`, async () => {
      await employer.openOverview();
      await employer.createAndSubmitListing(listing);
      await employer.openTalentSearch();
      AccountStore.saveLastInternship({ title: listing.title, employerSlug: empInfo.employerSlug });
      RunState.recordEntity({ kind: 'internship', title: listing.title, status: 'IN REVIEW' });
    });

    await test.step('2. Verify unapproved In-review listing is NOT visible on public /internships', async () => {
      await guestPage.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      await expect(guestPage.getByRole('link', { name: new RegExp(listing.title, 'i') })).toHaveCount(0);
    });

    await test.step('3. Admin approves & publishes internship listing from /admin/internships', async () => {
      await admin.approveAndPublishInternship(listing.title);
      RunState.recordEntity({
        kind: 'internship',
        title: listing.title,
        url: `${Env.baseUrl}${STATIC_DATA.routes.internships}`,
        status: 'PUBLISHED LIVE',
      });
    });

    if (empInfo.employerEmail && Env.mailpitUser && Env.mailpitPassword) {
      await test.step('4. Confirm Mailpit delivered "Your internship is live" email to Employer', async () => {
        const msg = await mailpit.waitForMessage(empInfo.employerEmail, {
          subjectIncludes: 'internship is live',
          afterIso: beforePublish,
        });
        expect(msg.Subject.toLowerCase()).toContain('live');
      });
    }
  } finally {
    await empCtx.context.close();
    await adminCtx.context.close();
    await guestCtx.close();
  }

  return { listing, employerSlug: empInfo.employerSlug };
}

/**
 * Employer reviews Learner application: checks pre-shortlist DPDP PII masking, clicks Shortlist,
 * clicks Show contact (revealing Email & Phone), checks status options, updates to Offered,
 * and confirms real-time sync in Learner's /dashboard/internships tracker.
 */
export async function shortlistRevealContactAndOffer(
  browser: Browser,
  learnerPage: import('@playwright/test').Page,
  listingTitle: string,
  learnerName: string,
  learnerEmail: string
): Promise<void> {
  const empCtx = await openRoleContext(browser, 'employer');
  try {
    expect(empCtx.hasSavedAuth, 'Employer auth must be active').toBe(true);
    const employer = new EmployerPage(empCtx.page);
    const dashboard = new DashboardPage(learnerPage);

    await test.step('Employer verifies pre-shortlist PII masking, Shortlists & Reveals Contact', async () => {
      await employer.openListingApplicant(listingTitle, learnerName);
      if (learnerEmail) {
        await employer.expectPreShortlistPiiMasked(learnerEmail);
      }
      const revealed = await employer.shortlistAndRevealContact();
      expect(revealed.emailVisible).toBe(true);
      expect(revealed.phoneVisible).toBe(true);
    });

    await test.step('Employer updates status to Offered & Learner confirms Shortlisted/Offered timeline', async () => {
      await employer.updateDecisionStatus('Offered');
      await dashboard.expectInternshipStatus(listingTitle, /shortlisted|offered/i);
      RunState.recordEntity({
        kind: 'application',
        title: `${listingTitle} (${learnerEmail || 'learner'})`,
        status: 'SHORTLISTED -> OFFERED',
      });
    });
  } finally {
    await empCtx.context.close();
  }
}
