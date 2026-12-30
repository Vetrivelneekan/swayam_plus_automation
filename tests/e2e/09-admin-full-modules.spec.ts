import { test, expect } from '@playwright/test';
import { isSavedAuthValid, openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';
import { STATIC_DATA } from '@data/staticData';

/**
 * Full Admin Governance Suite:
 * Audits ALL 9 Admin routes & tabs (/admin, /admin/partner-applications,
 * /admin/partner-applications/proposals, /admin/courses, /admin/course-changes,
 * /admin/pic, /admin/agencies, /admin/internships, /admin/users).
 * Requires a live server session (`npm run auth:admin`).
 */
test.describe('Full Coverage · Admin Console All Routes & Tabs', () => {
  test('[REQ-AFULL-001] Admin visits every console menu, switches sub-tabs & verifies governance tables', async ({
    browser,
  }) => {
    if (!isSavedAuthValid('admin')) {
      throw new Error('Admin session missing/expired. Run `npm run auth:admin` first.');
    }
    const { context, page } = await openRoleContext(browser, 'admin');
    try {
      await page.goto(STATIC_DATA.routes.adminHome, { waitUntil: 'domcontentloaded' });
      if (/\/login/i.test(page.url())) {
        throw new Error(
          'Admin session expired server-side (&stale=1). Run `npm run auth:admin` and enter 6-digit Authenticator code.'
        );
      }

      const admin = new AdminPage(page);
      await test.step('Navigate all 9 Admin routes & cycle through visible sub-tabs', async () => {
        await admin.verifyAllAdminMenusAndTabs();
      });

      await test.step('Verify /admin/internships Talent Search global toggle & /admin/users search controls', async () => {
        await admin.openInternships();
        await expect(page.locator('main')).toContainText(/review queue|employers|talent search|listings/i);

        await admin.openUsers();
        await expect(page.locator('main input, main [role="searchbox"]').first()).toBeVisible({ timeout: 10_000 });
      });
    } finally {
      await context.close();
    }
  });
});
