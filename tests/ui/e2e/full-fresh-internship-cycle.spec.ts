import { test, expect } from '@playwright/test';
import { EmployerPage } from '@pages/EmployerPage';
import { MailpitApi } from '@api/MailpitApi';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { buildRunId, buildUniqueEmail } from '@data/factory';
import { RunState } from '@utils/RunState';
import { Env } from '@utils/EnvUtil';

/**
 * KT Guide Section 06 — Fresh Employer Onboarding Cycle:
 * Creates a brand-new Employer via 4-step /eoi/employer with 4 synthetic statutory PDFs
 * (label-scoped uploads avoiding the Step 3 DOM file-input shift!) and verifies Mailpit receipt.
 *
 * NOTE: Set RUN_FRESH_ONBOARDING=true (automatically set by `npm run run:swayam` option 6).
 */
test.describe.serial('E2E · Fresh Employer Onboarding Cycle (KT Sec 06)', () => {
  const runId = buildRunId('pwemp');
  const orgName = `PW Auto Tech ${runId} Pvt Ltd`;
  const empEmail = buildUniqueEmail('pw-employer', 'pwemployerdemo.com');

  test.skip(
    process.env.RUN_FRESH_ONBOARDING !== 'true',
    'Set RUN_FRESH_ONBOARDING=true (or choose Option 6 in `npm run run:swayam`) to create a fresh Employer on Preprod'
  );

  test('[REQ-FRSH-EMP-001] Submit 4-step Employer EOI (/eoi/employer) with 4 synthetic PDFs', async ({
    page,
    request,
  }) => {
    const employer = new EmployerPage(page);
    const mailpit = new MailpitApi(request);
    const startedAt = new Date().toISOString();

    const pdfs = {
      incorporation: createSyntheticPdf(`${runId}-inc.pdf`, 'Incorporation Certificate'),
      panCard: createSyntheticPdf(`${runId}-pan.pdf`, 'Corporate PAN Sample'),
      gstOrTax: createSyntheticPdf(`${runId}-tan.pdf`, 'Corporate TAN Sample'),
      financial: createSyntheticPdf(`${runId}-fin.pdf`, 'Financial Statement Sample'),
    };

    await test.step(`1. Submit 4-step Employer EOI for "${orgName}" (label-scoped PDF uploads)`, async () => {
      await employer.submitEmployerEoi4Steps(
        {
          orgName,
          corporateEmail: empEmail,
          phone: '9876543211',
          website: 'https://pwemployerdemo.com',
          description:
            'Synthetic preprod employer created by Playwright automation to validate the complete four-step Employer Expression of Interest wizard, corporate email enforcement, statutory document uploads, Admin onboarding without MOU, listing publication, candidate shortlisting, audited contact reveal, and offer workflows.',
          cin: 'U72900TN2020PTC123456',
          pan: 'AAACP1234A',
          tan: 'CHEP12345A',
        },
        pdfs
      );
      RunState.recordAccount({
        role: 'employer',
        email: empEmail,
        mode: 'fresh',
        notes: `Org: ${orgName}`,
      });
    });

    await test.step('2. Confirm Mailpit received Employer application acknowledgement', async () => {
      test.skip(!Env.mailpitUser || !Env.mailpitPassword, 'Mailpit creds required');
      const msg = await mailpit.waitForMessage(empEmail, {
        subjectIncludes: 'offer internships',
        afterIso: startedAt,
      });
      expect(msg.Subject.toLowerCase()).toContain('internship');
    });
  });
});
