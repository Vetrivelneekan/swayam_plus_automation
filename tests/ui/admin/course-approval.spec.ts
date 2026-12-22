import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';

test.describe('Admin Course Approval & Proposals', () => {
  test('[REQ-ADM-001] Admin dashboard, proposals queue & ICC courses list render', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Admin 2FA first');
      const admin = new AdminPage(page);
      await admin.openDashboard();
      await admin.openProposals();
      await admin.openCourses('ICC');
      await expect(page.getByText(/ICC Action Dynamics/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
