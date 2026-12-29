import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Browser } from '@playwright/test';
import type { MailpitApi } from '@api/MailpitApi';
import type { CourseProposalData } from '@models/types';
import { defaultContextOptions, ensureLiveRoleSession, isSavedAuthValid, openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { CatalogPage } from '@pages/CatalogPage';
import { LoginPage } from '@pages/LoginPage';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import {
  buildCourseProposal,
  buildPartnerIdentity,
  buildPicIdentity,
  buildRunCode,
} from '@data/factory';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { RunState } from '@utils/RunState';

export interface PartnerSessionInfo {
  runId: string;
  orgName: string;
  partnerEmail: string;
  partnerSlug: string;
  picEmail: string;
}

export interface PublishedCourseInfo {
  proposal: CourseProposalData;
  slug: string;
  partnerOrgName: string;
}

/**
 * Ensures Admin has a valid live session (requires `npm run auth:admin` beforehand if expired).
 */
export function assertAdminAuthReady(): void {
  if (!isSavedAuthValid('admin')) {
    throw new Error(
      'Admin session missing or expired in playwright/.auth/admin.json. Run `npm run auth:admin` first (Mailpit email OTP is automatic; enter 6-digit Authenticator code).'
    );
  }
}

/**
 * Creates a brand-new Partner via public 3-step /eoi -> Mailpit -> Admin EOI approve ->
 * 5-step DD -> Admin DD approve + MOU PDF + Onboard + edit unlock -> First-login OTP + 2FA,
 * OR reuses existing saved Partner when `--reuse-partner` / `CREATE_NEW_PARTNER=false`.
 * Also ensures a valid PIC Reviewer session is ready.
 */
export async function ensurePartnerAndPicReady(
  browser: Browser,
  mailpit: MailpitApi,
  forceCreatePartner = Env.createNewPartner
): Promise<PartnerSessionInfo> {
  assertAdminAuthReady();

  const cached = AccountStore.load();
  let runId = buildRunCode();
  let orgName = cached.partner?.orgName || `Test Partner Default ${runId}`;
  let partnerEmail = '';
  let partnerSlug = '';

  if (!forceCreatePartner) {
    partnerEmail = cached.partner?.email || Env.staticPartnerEmail;
    partnerSlug = cached.partner?.slug || Env.staticPartnerSlug;

    const partnerSession = await ensureLiveRoleSession(
      browser,
      'partner',
      partnerEmail,
      STATIC_DATA.routes.partnerProposals,
      mailpit
    );
    if (partnerSession !== 'missing') {
      await test.step(
        `Reuse Partner session (${Env.maskEmail(partnerEmail) || 'partner.json'})`,
        async () => {
          expect(['reused', 'refreshed']).toContain(partnerSession);
        }
      );
      RunState.recordAccount({
        role: 'partner',
        email: partnerEmail || 'saved-partner-session',
        mode: 'static',
        slug: partnerSlug,
        notes: 'Reused saved Partner session',
      });
    } else {
      forceCreatePartner = true;
    }
  }

  if (forceCreatePartner) {
    Env.assertMailpitConfigured();
    const partnerIdentity = buildPartnerIdentity();
    runId = partnerIdentity.runCode;
    orgName = partnerIdentity.orgName;
    partnerEmail = partnerIdentity.email;
    const startedAt = new Date().toISOString();
    const supportingPdf = createSyntheticPdf(`test-partner-${runId}-doc.pdf`, `Supporting document for ${orgName}`);
    const mouPdf = createSyntheticPdf(`test-partner-${runId}-mou.pdf`, `Signed MOU for ${orgName}`);

    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const partnerPage = new PartnerPage(page);

      await test.step(`1. Partner submits 3-step EOI (/eoi) for "${orgName}" & verifies Mailpit ack`, async () => {
        await partnerPage.submitPublicEoi(
          {
            name: orgName,
            email: partnerEmail,
            phone: partnerIdentity.phone,
            website: partnerIdentity.website,
            address: partnerIdentity.address,
            year: partnerIdentity.year,
            contactName: partnerIdentity.contactName,
            designation: partnerIdentity.designation,
          },
          true
        );
        const eoiMail = await mailpit.waitForMessage(partnerEmail, {
          subjectIncludes: 'Expression of Interest',
          afterIso: startedAt,
        });
        expect(eoiMail.Subject.toLowerCase()).toContain('expression of interest');
      });

      await test.step('2. Admin approves Partner EOI & Mailpit delivers 30-day Due Diligence link', async () => {
        const { context: admCtx, page: admPage } = await openRoleContext(browser, 'admin');
        try {
          const admin = new AdminPage(admPage);
          await admin.approvePartnerEoi(orgName);
        } finally {
          await admCtx.close();
        }
      });

      await test.step('3. Partner completes 5-step Due Diligence (org carry-forward check + 4 PDFs)', async () => {
        const ddUrl = await mailpit.waitForDueDiligenceLink(partnerEmail, startedAt);
        await partnerPage.completeDueDiligence5Steps(ddUrl, supportingPdf, orgName);
      });

      await test.step('4. Admin approves DD, records signed MOU PDF (3 yr) & Onboards Partner', async () => {
        const { context: admCtx, page: admPage } = await openRoleContext(browser, 'admin');
        try {
          const admin = new AdminPage(admPage);
          partnerSlug = await admin.approveDdRecordMouAndOnboard(orgName, mouPdf);
          await admin.unlockPartnerCourseEditPermissions(partnerSlug).catch(() => {});
        } finally {
          await admCtx.close();
        }
      });

      await test.step('5. First-time Partner login (Mailpit OTP + auto-captured 2FA) & save session', async () => {
        const login = new LoginPage(page);
        await login.completeLoginWithMailpit(partnerEmail, 'partner', mailpit);
        const partnerAuthPath = STATIC_DATA.authFile('partner');
        fs.mkdirSync(path.dirname(partnerAuthPath), { recursive: true });
        await ctx.storageState({ path: partnerAuthPath });

        AccountStore.saveAccount('partner', { email: partnerEmail, orgName, slug: partnerSlug });
        RunState.recordAccount({
          role: 'partner',
          email: partnerEmail,
          mode: 'fresh',
          slug: partnerSlug,
          notes: `Fresh org: ${orgName}`,
        });
      });
    } finally {
      await ctx.close();
    }
  }

  // Ensure PIC reviewer session exists (reuse or provision once via Admin)
  let picEmail = cached.pic?.email || Env.staticPicEmail;
  const picState = await ensureLiveRoleSession(browser, 'pic', picEmail, STATIC_DATA.routes.picHome, mailpit);
  if (picState === 'missing') {
    Env.assertMailpitConfigured();
    const picIdentity = buildPicIdentity();
    const { context: admCtx, page: admPage } = await openRoleContext(browser, 'admin');
    try {
      const admin = new AdminPage(admPage);
      await test.step(`6. Admin creates PIC Reviewer (${picIdentity.email})`, async () => {
        await admin.createPicMember(picIdentity.email, picIdentity.name);
        picEmail = picIdentity.email;
        AccountStore.saveAccount('pic', { email: picEmail });
      });
    } finally {
      await admCtx.close();
    }

    const picCtx = await browser.newContext(defaultContextOptions());
    try {
      const picPage = await picCtx.newPage();
      const login = new LoginPage(picPage);
      await test.step(`7. Sign in PIC (${picEmail}) & save session`, async () => {
        await login.completeLoginWithMailpit(picEmail, 'pic', mailpit);
        const picAuthPath = STATIC_DATA.authFile('pic');
        fs.mkdirSync(path.dirname(picAuthPath), { recursive: true });
        await picCtx.storageState({ path: picAuthPath });
      });
    } finally {
      await picCtx.close();
    }
  }

  return { runId, orgName, partnerEmail, partnerSlug, picEmail };
}

/**
 * Full Course Proposal -> Admin Send to PIC -> PIC Accept -> Admin Forward ->
 * Partner 10-Tab Detailed Submission -> Admin Approve, Schedule & Publish ->
 * Portal Verification (Draft not public before publish; Published visible in Partner & Admin).
 */
export async function proposeApproveAndPublishPartnerCourse(
  browser: Browser,
  partnerInfo: PartnerSessionInfo
): Promise<PublishedCourseInfo> {
  const proposal = buildCourseProposal();
  const partnerCtx = await openRoleContext(browser, 'partner');
  const adminCtx = await openRoleContext(browser, 'admin');
  const picCtx = await openRoleContext(browser, 'pic');
  const guestCtx = await browser.newContext(defaultContextOptions());
  const guestPage = await guestCtx.newPage();

  let publishedSlug = proposal.slug;
  try {
    expect(partnerCtx.hasSavedAuth, 'Partner auth must be active').toBe(true);
    expect(adminCtx.hasSavedAuth, 'Admin auth must be active').toBe(true);
    expect(picCtx.hasSavedAuth, 'PIC auth must be active').toBe(true);

    const partner = new PartnerPage(partnerCtx.page);
    const admin = new AdminPage(adminCtx.page);
    const pic = new PicPage(picCtx.page);
    const guestCatalog = new CatalogPage(guestPage);

    await test.step('0. Admin ensures Course Proposal submission cycle is Open', async () => {
      await admin.ensureCourseProposalCycleOpen();
    });

    await test.step(`1. Partner submits 5-step Free course proposal "${proposal.title}"`, async () => {
      await partner.openProposals();
      // Partner must NOT have direct self-publish button on proposals list
      await expect(partnerCtx.page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);
      await partner.proposeCourse5Steps(proposal, `${Env.partnerLmsUrl}/courses/icc-action-dynamics`);
      RunState.recordEntity({ kind: 'proposal', title: proposal.title, status: 'AWAITING REVIEW' });
    });

    await test.step('2. Admin assigns awaiting-review proposal to PIC ("Send to PIC")', async () => {
      await admin.sendProposalToPic(proposal.title, partnerInfo.picEmail || undefined);
    });

    await test.step('3. PIC reviews queue & accepts assigned proposal in /pic', async () => {
      await pic.acceptAssignedProposal(proposal.title);
    });

    await test.step('4. Admin forwards PIC-accepted proposal to Partner', async () => {
      await admin.forwardProposalToPartner(proposal.title);
    });

    await test.step('5. Partner completes 10-tab Detailed Course Info & submits for review', async () => {
      await partner.fillDetailedCourse10Tabs(proposal);
    });

    await test.step('6. Verify unpublished course is NOT exposed in public /catalog before Admin Publish', async () => {
      await guestCatalog.expectCourseNotPublic(proposal.title);
    });

    await test.step('7. Admin approves course details, schedules dates & publishes course live', async () => {
      const createdSlug = await admin.approveProposalDetails(proposal.title);
      publishedSlug = await admin.scheduleAndPublishCourse(createdSlug || proposal.slug);
    });

    await test.step('8. Verify published course on Partner (/partner/courses, tabs) & Admin (/admin/courses)', async () => {
      await partner.openCourses();
      await expect(partnerCtx.page.getByText(new RegExp(proposal.title, 'i')).first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(partnerCtx.page.getByText(/published/i).first()).toBeVisible();
      await partner.openAgencies();
      await partner.openCourseChanges();
      await partner.openIntegration();

      await admin.expectCoursePublished(proposal.title);

      AccountStore.saveLastCourse({
        title: proposal.title,
        slug: publishedSlug,
        partnerSlug: partnerInfo.partnerSlug,
      });
      RunState.recordEntity({
        kind: 'course',
        title: proposal.title,
        slugOrId: publishedSlug,
        url: `${Env.baseUrl}/courses/${publishedSlug}`,
        status: 'PUBLISHED LIVE',
      });
    });
  } finally {
    await partnerCtx.context.close();
    await adminCtx.context.close();
    await picCtx.context.close();
    await guestCtx.close();
  }

  return {
    proposal,
    slug: publishedSlug,
    partnerOrgName: partnerInfo.orgName,
  };
}
