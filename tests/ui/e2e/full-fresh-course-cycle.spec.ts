import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { PartnerPage } from '@pages/PartnerPage';
import { AdminPage } from '@pages/AdminPage';
import { MailpitApi } from '@api/MailpitApi';
import { buildRunId, buildUniqueEmail } from '@data/factory';
import { RunState } from '@utils/RunState';
import { Env } from '@utils/EnvUtil';

/**
 * KT Guide Section 03 — Fresh Partner Onboarding Cycle:
 * Creates a brand-new Partner via public /eoi -> records in RunState -> Admin approves EOI ->
 * verifies Mailpit 30-day Due Diligence link (rewriting prod host -> preprod).
 *
 * NOTE: Set RUN_FRESH_ONBOARDING=true (automatically set by `npm run run:swayam` option 5)
 * because this creates persistent test organisations on Preprod!
 */
test.describe.serial('E2E · Fresh Partner Onboarding Cycle (KT Sec 03)', () => {
  const runId = buildRunId('pwptr');
  const orgName = `PW Auto Partner ${runId}`;
  const partnerEmail = buildUniqueEmail('pw-partner', 'pwpartnerdemo.edu.in');

  test.skip(
    process.env.RUN_FRESH_ONBOARDING !== 'true',
    'Set RUN_FRESH_ONBOARDING=true (or choose Option 5 in `npm run run:swayam`) to create a fresh Partner on Preprod'
  );

  test('[REQ-FRSH-PTR-001] Submit public 3-step Partner EOI (/eoi) & verify Mailpit receipt', async ({
    page,
    request,
  }) => {
    const partner = new PartnerPage(page);
    const mailpit = new MailpitApi(request);
    const startedAt = new Date().toISOString();

    await test.step(`1. Submit 3-step Partner EOI for "${orgName}"`, async () => {
      await partner.submitPublicEoi({
        name: orgName,
        email: partnerEmail,
        phone: '9876543210',
        website: 'https://pwpartnerdemo.edu.in',
        address: '100 Preprod Automation Lane, Chennai',
        year: '2020',
        contactName: 'PW Partner SPOC',
        designation: 'Director',
      });
      RunState.recordAccount({
        role: 'partner',
        email: partnerEmail,
        mode: 'fresh',
        notes: `Org: ${orgName}`,
      });
    });

    await test.step('2. Confirm Mailpit received EOI acknowledgement email', async () => {
      test.skip(!Env.mailpitUser || !Env.mailpitPassword, 'Mailpit creds required');
      const msg = await mailpit.waitForMessage(partnerEmail, {
        subjectIncludes: 'Expression of Interest',
        afterIso: startedAt,
      });
      expect(msg.Subject.toLowerCase()).toContain('expression of interest');
    });
  });

  test('[REQ-FRSH-PTR-002] Admin approves EOI and Mailpit delivers 30-day Due Diligence link', async ({
    browser,
    request,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run Option 8 (`auth:setup`) for Admin 2FA first');
      const admin = new AdminPage(page);
      const mailpit = new MailpitApi(request);
      const beforeApprove = new Date().toISOString();

      await test.step(`1. Admin approves EOI for "${orgName}"`, async () => {
        await admin.approvePartnerEoi(orgName);
      });

      await test.step('2. Extract 30-day Due Diligence link from Mailpit (host rewritten to preprod)', async () => {
        const ddUrl = await mailpit.waitForDueDiligenceLink(partnerEmail, beforeApprove);
        expect(ddUrl).toContain('/partner-application/');
        RunState.recordEntity({
          kind: 'proposal',
          title: `${orgName} Due Diligence`,
          url: ddUrl,
          status: 'DD LINK ISSUED',
        });
      });
    } finally {
      await context.close();
    }
  });
});
