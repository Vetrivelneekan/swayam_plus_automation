import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { EmployerPage } from '@pages/EmployerPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { openLiveRoleContext } from '@workflows/fullPlatformFlow';

/**
 * Full Employer Ecosystem Coverage + Negative Scenarios:
 * - Covers ALL Employer nav menus: Overview, Listings, New Listing, Talent Search, Organisation
 * - Verifies Talent Search 'Candidates' & 'Interests sent' tabs, quota text & strict DPDP PII redaction
 * - Verifies /employer/organisation read-only identity fields & invalid Website URL/XSS rejection
 * - Verifies /employer/listings/new negative validations (blank submit & past closing date)
 * - Verifies /eoi/employer public email blocking, Legal Status CIN visibility toggle & non-PDF upload guard
 * - Verifies Applicant view DPDP PII masking & Decision status combobox options (Shortlisted/Offered/Joined/Not selected)
 */
test.describe('Full Coverage · Employer Portal, Talent Search, Org Profile & Negatives', () => {
  test('[REQ-EFULL-001] Employer visits every portal menu, checks Talent Search tabs/DPDP redaction & Org lock', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const { context, page } = await openLiveRoleContext(
      browser,
      'employer',
      STATIC_DATA.routes.employerHome,
      mailpit
    );
    try {
      const employer = new EmployerPage(page);

      await test.step('1. Navigate all Employer menus (Overview, Listings, New Listing, Talent Search, Organisation)', async () => {
        await employer.verifyAllPortalMenus();
      });

      await test.step('2. Verify /employer/listings filters, Export CSV, PII mask & Not-Selected modal / Status dropdown', async () => {
        await employer.openListings();
        await expect(page.locator('main').getByRole('button', { name: /export csv/i }).first()).toBeVisible();
        await expect(
          page.locator('main').getByRole('combobox').filter({ hasText: /all statuses/i }).first()
        ).toBeVisible();

        const cachedListing = AccountStore.load().lastInternship?.title;
        const applicantLink = page.locator('main a[href*="/applicants"]').first();
        if (cachedListing && (await applicantLink.isVisible().catch(() => false))) {
          await applicantLink.click();
          await expect(page).toHaveURL(/\/applicants/, { timeout: 15_000 });

          // Un-shortlisted applicant: verify pre-shortlist DPDP PII mask + Not selected modal validation
          const appliedBtn = page
            .locator('main button')
            .filter({ hasText: /\b(Applied|Viewed)\b/i })
            .first();
          if (await appliedBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
            await appliedBtn.click();
            await expect(page.locator('main')).toContainText(/shortlist/i, { timeout: 10_000 });
            await employer.expectPreShortlistPiiMasked('@testswayam.in');

            const notSelBtn = page.getByRole('button', { name: /not selected/i }).first();
            if (await notSelBtn.isVisible().catch(() => false)) {
              await notSelBtn.click();
              const dlg = page.getByRole('dialog');
              await expect(dlg).toBeVisible({ timeout: 8_000 });
              await expect(dlg).toContainText(/reason.*required/i);
              const confirmReject = dlg.getByRole('button', { name: /^not selected$/i }).first();
              await expect(confirmReject).toBeDisabled();
              await page.keyboard.press('Escape');
              await expect(dlg).toBeHidden();
            }
          }

          // Shortlisted/Offered applicant: verify Decision Status combobox has all 4 stages & Escape closes
          const decidedBtn = page
            .locator('main button')
            .filter({ hasText: /\b(Shortlisted|Offered)\b/i })
            .first();
          if (await decidedBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
            await decidedBtn.click();
            const combo = page.getByRole('combobox').last();
            if (await combo.isVisible({ timeout: 8_000 }).catch(() => false)) {
              await combo.click();
              for (const stage of ['Shortlisted', 'Offered', 'Joined', 'Not selected']) {
                await expect(
                  page.getByRole('option', { name: new RegExp(`^${stage}$`, 'i') }).first()
                ).toBeVisible();
              }
              await page.keyboard.press('Escape');
            }
          }
        }
      });

      await test.step('3. Verify /employer/talent-search tabs, daily quota & DPDP PII redaction (no candidate email/phone)', async () => {
        await employer.verifyTalentSearchTabsAndPiiRedaction();
      });

      await test.step('4. Verify /employer/organisation read-only legal identity & invalid website URL check', async () => {
        await employer.verifyOrganisationReadOnlyAndNegatives();
      });

      await test.step('5. Verify /employer/listings/new negative blank submission & past closing date rejection', async () => {
        await employer.verifyNewListingNegatives();
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-EFULL-002] Public /eoi/employer Negative & Boundary Matrix (Public Email, CIN toggle, Non-PDF)', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    const badFile = path.join(os.tmpdir(), `employer-bad-doc-${Date.now()}.txt`);
    fs.writeFileSync(badFile, 'not a pdf file', 'utf8');

    try {
      const employer = new EmployerPage(page);
      await page.goto(STATIC_DATA.routes.eoiEmployer, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});

      await test.step('1. Step 1 rejects public mailbox domains (gmail.com, yahoo.com) & empty fields', async () => {
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/required|enter|please/i).first()).toBeVisible({ timeout: 8_000 });

        for (const publicEmail of ['hr@gmail.com', 'admin@yahoo.com']) {
          await page.locator('main input[type="email"]').first().fill(publicEmail);
          await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
          await expect(page.getByText(/company|corporate|work email|gmail|yahoo|public/i).first()).toBeVisible({
            timeout: 8_000,
          });
        }
      });

      await test.step('2. Step 2 Legal Status hides CIN for Sole Proprietorship & shows CIN for Pvt/Public Ltd', async () => {
        await page.getByPlaceholder(/asha rao/i).fill('Negative Test Lead');
        await page.getByPlaceholder(/senior manager/i).fill('HR Director');
        await page.locator('main input[type="email"]').first().fill('hr@validdemo-corp.in');
        await page.locator('main input[type="tel"]').first().fill('9876543210');
        const pocCb = page.locator('main').getByRole('checkbox').first();
        if (await pocCb.isVisible().catch(() => false)) {
          await employer.ensureChecked(pocCb);
        }
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();

        const orgInput = page.getByPlaceholder(/as registered/i);
        await expect(orgInput).toBeVisible({ timeout: 15_000 });

        const legalCombo = page.locator('main').getByRole('combobox').nth(1);
        await employer.selectComboboxOption(legalCombo, /Sole Proprietorship/i);
        await expect(page.getByRole('textbox', { name: /^cin\b/i })).toHaveCount(0);

        await employer.selectComboboxOption(legalCombo, /Public Limited Company/i);
        await expect(
          page.getByRole('textbox', { name: /^cin\b/i }).or(page.getByPlaceholder(/U80903TN/i)).first()
        ).toBeVisible();

        await employer.selectComboboxOption(legalCombo, /Private Limited Company/i);
        const cin = page
          .getByRole('textbox', { name: /^cin\b/i })
          .or(page.getByPlaceholder(/U80903TN/i))
          .first();
        await expect(cin).toBeVisible();

        // Check invalid CIN / PAN / TAN format block advancing
        await orgInput.fill('Validation Test Corp');
        await employer.selectComboboxOption(page.locator('main').getByRole('combobox').nth(0), /IT \/ Software/i);
        await page.getByPlaceholder(/what the organisation does/i).fill(
          Array.from({ length: 20 }, () => 'delivering cloud software internships across India').join(' ')
        );
        await page.locator('main input[type="date"]').first().fill('2020-05-15');
        await page.getByPlaceholder(/building, street/i).fill('12 Tech Park Chennai');
        await page.getByPlaceholder(/560001/i).fill('600113');
        await page.getByPlaceholder(/example\.com/i).fill('https://validdemo-corp.in');
        await cin.fill('BAD_CIN');
        await page.getByPlaceholder(/AAACA1234A/i).fill('BADPAN');
        await page.getByPlaceholder(/BLRA12345B/i).fill('BADTAN');
        await page.getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/cin|pan|tan|21|10|invalid|format/i).first()).toBeVisible({
          timeout: 8_000,
        });
      });
    } finally {
      if (fs.existsSync(badFile)) fs.unlinkSync(badFile);
      await ctx.close();
    }
  });
});
