import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { EmployerPage } from '@pages/EmployerPage';
import { DashboardPage } from '@pages/DashboardPage';
import { Env } from '@utils/EnvUtil';
import { STATIC_DATA } from '@data/staticData';

/**
 * Full Closed-Loop Internship Hiring Lifecycle (Sequential):
 * 1. Public /internships shows published KT internship listing
 * 2. Admin confirms Employer Talent Search override state
 * 3. Employer views /employer dashboard, listings & Talent Search
 * 4. Learner sees application tracker & status timeline in /dashboard/internships
 */
test.describe.serial('E2E · Employer Internship Hiring Cycle', () => {
  test('[REQ-E2E-INT-001] Published internship is visible to learners on /internships', async ({
    page,
  }) => {
    await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(new RegExp(Env.liveInternshipTitle, 'i')).first()).toBeVisible();
  });

  test('[REQ-E2E-INT-002] Admin internships console loads review queue & published listings', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Admin 2FA first');
      const admin = new AdminPage(page);
      await admin.openInternships();
      await expect(page.getByText(/review queue|listings/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-INT-003] Employer portal & Talent Search render cleanly', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'employer');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Employer 2FA first');
      const emp = new EmployerPage(page);
      await emp.openOverview();
      await emp.openTalentSearch();
      await expect(page.getByText(/talent search|candidates/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-INT-004] Learner sees Offered/application tracker in /dashboard/internships', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'learner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Learner auth first');
      const dashboard = new DashboardPage(page);
      await dashboard.expectInternshipStatus(Env.liveInternshipTitle, /applied|shortlisted|offered/i);
    } finally {
      await context.close();
    }
  });
});
