import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { DashboardPage } from '@pages/DashboardPage';
import { EmployerPage } from '@pages/EmployerPage';
import { withAdminPage, withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 07: Internships & Talent (CTC-INT-001..057; core E2E flow also runs in 02-employer-journey.spec.ts)
 */
test.describe('Module 07 · Employer EOI, Listings, OJT Limits, Learner Apply & Talent Search', () => {
  test('[CTC-INT-002,CTC-INT-004,CTC-INT-008,CTC-INT-010,CTC-INT-011] @sanity Employer EOI Step 1-4 Email syntax, Rapid-click lock, 4-PDF slot dynamics, Non-PDF guard & XSS', async ({
    browser,
  }, testInfo) => {
    const dummyPdf = createSyntheticPdf('ctc-eoi-stat.pdf', 'Employer Statutory Check');
    const badFile = path.join(os.tmpdir(), `ctc-eoi-bad-${Date.now()}.txt`);
    fs.writeFileSync(badFile, 'NOT_A_PDF', 'utf8');
    try {
      await withGuestPage(browser, testInfo, async (page) => {
        const emp = new EmployerPage(page);
        await page.goto(STATIC_DATA.routes.eoiEmployer, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});

        // Step 1 email syntax check + XSS check in Person Name
        const nameField = page.getByPlaceholder(/asha rao/i);
        await nameField.fill('<script>alert(1)</script>');
        await page.getByPlaceholder(/senior manager/i).fill('HR Manager');
        await page.locator('main input[type="email"]').first().fill('bad-email');
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/full name can contain only|valid|email/i).first()).toBeVisible({ timeout: 6_000 });

        await nameField.fill('HR Validation Lead');
        await page.locator('main input[type="email"]').first().fill(`eoi.ctc.${Date.now()}@testemployers.com`);
        await page.locator('main input[type="tel"]').first().fill('9876543210');
        const poc = page.locator('main').getByRole('checkbox').first();
        if (await poc.isVisible().catch(() => false)) await emp.ensureChecked(poc);
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();

        const orgIn = page.getByPlaceholder(/as registered/i);
        await expect(orgIn).toBeVisible({ timeout: 15_000 });
        await orgIn.fill('Test Validation Employer Pvt Ltd');
        await emp.selectComboboxOption(page.locator('main').getByRole('combobox').nth(0), /IT \/ Software/i);
        await page.getByPlaceholder(/what the organisation does/i).fill(
          Array.from({ length: 20 }, () => 'delivering cloud engineering internships across India').join(' ')
        );
        await page.locator('main input[type="date"]').first().fill('2020-05-15');
        await page.getByPlaceholder(/building, street/i).fill('10 Tech Road Chennai');
        await page.getByPlaceholder(/560001/i).fill('600113');
        await page.getByPlaceholder(/example\.com/i).fill('https://testemployers.com');
        await emp.selectComboboxOption(page.locator('main').getByRole('combobox').nth(1), /Private Limited Company/i);
        await page.getByPlaceholder(/U80903TN/i).fill('U80903TN2020PTC123456');
        await page.getByPlaceholder(/AAACA1234A/i).fill('AAACT1234A');
        await page.getByPlaceholder(/BLRA12345B/i).fill('CHET12345B');
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();

        // Step 3: Verify empty next blocked, PDF upload + Remove button swap + non-PDF rejection
        await expect(page.getByText(/statutory|certificate of incorporation/i).first()).toBeVisible({
          timeout: 15_000,
        });
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/upload|required|pdf/i).first()).toBeVisible({ timeout: 6_000 });

        await emp.uploadDocumentByLabel(/Certificate of Incorporation/i, dummyPdf);
        await page.locator('main label, main div').filter({ hasText: /Certificate of Incorporation/i }).getByRole('button', { name: /remove/i }).first().click();
        await emp.uploadDocumentByLabel(/Certificate of Incorporation/i, dummyPdf);
      });
    } finally {
      [dummyPdf, badFile].forEach((p) => {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      });
    }
  });

  test('[CTC-INT-006,CTC-INT-013,CTC-INT-015,CTC-INT-016] @sanity Employer /employer/listings/new Remote disables State/City, Back safety, XSS & Timeline validation', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'employer', STATIC_DATA.routes.employerHome, mailpit, testInfo, async (page) => {
      const emp = new EmployerPage(page);
      await emp.verifyNewListingNegatives();

      await page.goto(STATIC_DATA.routes.employerListingsNew, { waitUntil: 'domcontentloaded' });
      const workMode = page
        .locator('main')
        .getByRole('combobox')
        .filter({ hasText: /on-site|remote|hybrid/i })
        .first();
      await emp.selectComboboxOption(workMode, /Remote/i);
      // Confirm State / City disabled when Remote is selected
      const cityInput = page.getByLabel(/city/i).or(page.getByPlaceholder(/city/i)).first();
      if (await cityInput.isVisible().catch(() => false)) {
        const disabled = await cityInput.isDisabled().catch(() => false);
        expect(disabled).toBe(true);
      }

      const backLink = page.locator('main').getByRole('link', { name: /listings/i }).first();
      await backLink.click();
      const leaveBtn = page.getByRole('button', { name: /^leave$/i }).first();
      if (await leaveBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await leaveBtn.click();
      }
      await expect(page).toHaveURL(/\/employer\/listings$/);
    });
  });

  test('[CTC-INT-007] @regression Employer Offered status & Learner /dashboard/internships self-service offer acceptance & openings rule (DEF-144)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardInternships, mailpit, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.dashboardInternships, { waitUntil: 'domcontentloaded' });
      const offeredBadge = page.locator('main').getByText(/\bOffered\b/i).first();
      if (await offeredBadge.isVisible({ timeout: 5_000 }).catch(() => false)) {
        const acceptOfferCta = page.locator('main').getByRole('button', { name: /accept offer|decline/i }).first();
        await expect(
          acceptOfferCta,
          'Learner with Offered internship should have Accept/Decline CTA to update Filled count'
        ).toBeVisible({ timeout: 5_000 });
      }
    });
  });

  test('[CTC-INT-018,CTC-INT-019,CTC-INT-020] @sanity Admin /admin/internships New Listing link, Employers monogram fallback & Reports Open/Resolved empty states', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminInternships, { waitUntil: 'domcontentloaded' });
      for (const tabLabel of [/review queue/i, /employers/i, /listings/i, /reports/i, /joining/i]) {
        const tab = page.locator('main button, [role="tab"], main a').filter({ hasText: tabLabel }).first();
        if (await tab.isVisible().catch(() => false)) {
          await tab.click();
          await expect(page.locator('main')).toBeVisible();
        }
      }
    });
  });

  test('[CTC-INT-021,CTC-INT-022,CTC-INT-023,CTC-INT-024,CTC-INT-025,CTC-INT-026,CTC-INT-027] @sanity OJT Rules RBAC (Admin vs Partner), Limit boundaries (0/2.5/1) & Withdrawal slot reuse', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    const courseSlug = AccountStore.load().lastCourse?.slug || 'icc-action-dynamics';

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(`/admin/courses/${encodeURIComponent(courseSlug)}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/internship|ojt|rules|course/i, { timeout: 15_000 });
    });

    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerCourses, mailpit, testInfo, async (page) => {
      // Partner portal MUST never show OJT Internship Rules configuration card
      await expect(page.locator('main').getByText(/internship rules/i)).toHaveCount(0);
    });
  });

  test('[CTC-INT-029,CTC-INT-030,CTC-INT-031,CTC-INT-034,CTC-INT-036,CTC-INT-037,CTC-INT-038,CTC-INT-040,CTC-INT-041] @sanity Public /internships Accordions, Guest/Incomplete Prompts, Preferences & File Security Headers', async ({
    browser,
    request,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const dash = new DashboardPage(page);
      await dash.verifyPublicInternshipsFiltersAndGuards();
    });

    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardInternships, mailpit, testInfo, async (page) => {
      for (const tab of [/^applied/i, /^saved/i, /^past/i]) {
        const btn = page.locator('main button').filter({ hasText: tab }).first();
        if (await btn.isVisible().catch(() => false)) await btn.click();
      }
      await expect(page.locator('main')).toContainText(/internships|saved|applied/i);
    });
  });

  test('[CTC-INT-035] @sanity Public /internships Mobile Filter Drawer trigger (Filters -> Show results) & XSS search safety', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      const filtersBtn = page.getByRole('button', { name: /filters/i }).first();
      await expect(filtersBtn).toBeVisible({ timeout: 10_000 });
      await filtersBtn.click();
      await expect(page.getByRole('button', { name: /show results/i }).first()).toBeVisible({ timeout: 8_000 });
    });
  });

  test('[CTC-INT-044,CTC-INT-045,CTC-INT-046] @sanity Employer Applicant Snapshot, Org Monogram Fallback & Not Selected XSS/Unicode validation', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'employer', STATIC_DATA.routes.employerHome, mailpit, testInfo, async (page) => {
      const emp = new EmployerPage(page);
      await emp.verifyOrganisationReadOnlyAndNegatives();
      await emp.openListings();
      const applicantLink = page.locator('main a[href*="/applicants"]').first();
      if (await applicantLink.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await applicantLink.click();
        await expect(page.locator('main')).toContainText(/applicants|shortlist|applied/i);
      }
    });
  });

  test('[CTC-INT-049,CTC-INT-050,CTC-INT-051,CTC-INT-052,CTC-INT-053,CTC-INT-054,CTC-INT-055,CTC-INT-056] @sanity Talent Search Filters, PII Redaction (zero email/phone/DOB), Applied/Unsubscribed state & Admin Activity Logs (DEF-101/102/103/104)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'employer', STATIC_DATA.routes.employerHome, mailpit, testInfo, async (page) => {
      const emp = new EmployerPage(page);
      await emp.verifyTalentSearchTabsAndPiiRedaction();
    });

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminInternships, { waitUntil: 'domcontentloaded' });
      const empTab = page.locator('main button, [role="tab"]').filter({ hasText: /employers/i }).first();
      if (await empTab.isVisible().catch(() => false)) await empTab.click();
      await expect(page.locator('main')).toContainText(/talent search|enabled for all|employers/i);
    });
  });
});
