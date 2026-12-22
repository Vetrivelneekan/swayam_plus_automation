import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { EmployerPage } from '@pages/EmployerPage';
import { DashboardPage } from '@pages/DashboardPage';
import { Env } from '@utils/EnvUtil';
import { RunState } from '@utils/RunState';
import { STATIC_DATA } from '@data/staticData';

/**
 * Full Closed-Loop Employer Internship Hiring Cycle (Sequential).
 * Tracks every account & listing via RunState and prints live radio checkmarks per step.
 */
test.describe.serial('E2E · Employer Internship Hiring Cycle', () => {
  test('[REQ-E2E-INT-001] Published internship is visible to learners on /internships', async ({
    page,
  }) => {
    await test.step(`1. Open /internships and verify "${Env.liveInternshipTitle}" is listed live`, async () => {
      await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText(new RegExp(Env.liveInternshipTitle, 'i')).first()).toBeVisible();
      RunState.recordEntity({
        kind: 'internship',
        title: Env.liveInternshipTitle,
        url: `${Env.baseUrl}${STATIC_DATA.routes.internships}`,
        status: 'LIVE ON FRONTEND',
      });
    });
  });

  test('[REQ-E2E-INT-002] Admin internships console loads review queue & published listings', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first (asks for Admin 2FA)');
      const admin = new AdminPage(page);
      await test.step('1. Open /admin/internships and verify Review queue / Listings', async () => {
        await admin.openInternships();
        await expect(page.getByText(/review queue|listings/i).first()).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-INT-003] Employer portal & Talent Search render cleanly', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'employer');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first (asks for Employer 2FA)');
      const emp = new EmployerPage(page);
      await test.step('1. Open /employer dashboard & verify workspace', async () => {
        await emp.openOverview();
        RunState.recordAccount({
          role: 'employer',
          email: Env.staticEmployerEmail || 'employer@configured',
          mode: 'static',
          slug: Env.staticEmployerSlug,
        });
      });
      await test.step('2. Open /employer/talent-search and confirm candidate list renders', async () => {
        await emp.openTalentSearch();
        await expect(page.getByText(/talent search|candidates/i).first()).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-INT-004] Learner sees application / Offered status in /dashboard/internships', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'learner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first');
      const dashboard = new DashboardPage(page);
      await test.step(`1. Verify "${Env.liveInternshipTitle}" status timeline in /dashboard/internships`, async () => {
        await dashboard.expectInternshipStatus(Env.liveInternshipTitle, /applied|shortlisted|offered/i);
      });
    } finally {
      await context.close();
    }
  });
});
