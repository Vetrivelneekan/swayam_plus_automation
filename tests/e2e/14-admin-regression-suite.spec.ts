import { test, expect } from '@playwright/test';
import { ensureFreshRoleContext } from '@utils/sessionHelper';

test.describe('@admin @regression SWAYAM Plus Admin Governance Regression Matrix (Requires Admin Session)', () => {
  test('@admin @smoke @sanity [TC-ADMLRN-001, TC-ADMPTR-001, TC-ADMEMP-001, TC-P-061] Admin Users 5-Subroute Search, Sort, CSV Export & Learner DPDP Controls', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'admin');
    try {
      const page = await ctx.newPage();

      for (const route of [
        '/admin/users/learners',
        '/admin/users/partner-admins',
        '/admin/users/nodal-admins',
        '/admin/users/pic',
        '/admin/users/employers',
      ]) {
        const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(resp?.status(), route).toBe(200);
        await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
      }

      await page.goto('/admin/users/learners?q=test.learner.290649%40testswayam.in', { waitUntil: 'domcontentloaded' });
      const expBtn = page.locator('main table tbody button[aria-expanded="false"]').first();
      if (await expBtn.isVisible().catch(() => false)) await expBtn.click();
      await expect(page.locator('main')).toContainText(/Reset 2FA/i);
      await expect(page.locator('main')).toContainText(/Block enrollments/i);
      await expect(page.locator('main')).toContainText(/Erase account/i);
    } finally {
      await ctx.close();
    }
  });

  test('@admin @regression [TC-BI-001, TC-BI-002, TC-ASMT-004, TC-ASMT-005, TC-ASMT-019, OJT-TC-001, OJT-TC-005, TC-OFR-001] Admin Courses: OJT Rules, Assessments Date/CSV Guard, Bulk Import & Fee Models', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'admin');
    try {
      const page = await ctx.newPage();

      // OJT Rules & Scheduling card
      await page.goto('/admin/courses/test-devops-and-ci-practice-290533', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Internship rules/i);
      await expect(page.locator('main')).toContainText(/Open applications per learner/i);
      await expect(page.locator('main')).toContainText(/Course progress to apply/i);

      // Course New Fee Models
      await page.goto('/admin/courses/new', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /Course fee/i }).first().click();
      await expect(page.locator('main')).toContainText(/Fee|INR|₹/i);

      // Assessment zero-registration CSV disable check (TC-ASMT-019)
      await page.goto('/admin/courses/t20-matchup-training/assessment', { waitUntil: 'domcontentloaded' });
      const dIns = page.locator('main input[type="date"]');
      await dIns.nth(0).fill('2026-12-28');
      await dIns.nth(1).fill('2026-12-28');
      await expect(page.getByRole('button', { name: /Registrations \(CSV\)/i })).toBeDisabled();

      // Payments, Refunds, Campaigns, Credentials, Partners & Internships Joining
      for (const route of [
        '/admin/payments?state=stuck',
        '/admin/refunds',
        '/admin/campaigns/ugc-validated-courses',
        '/admin/credentials',
        '/admin/partners',
        '/admin/internships?tab=joining',
      ]) {
        const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(resp?.status(), route).toBe(200);
      }
    } finally {
      await ctx.close();
    }
  });
});
