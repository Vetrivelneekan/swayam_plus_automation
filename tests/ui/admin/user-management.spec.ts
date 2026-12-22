import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { AdminPage } from '@pages/AdminPage';

test.describe('Admin Users, PIC & Nodal Agencies', () => {
  test('[REQ-ADM-002] Admin users directory, PIC committee & agencies views load', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Admin 2FA first');
      const admin = new AdminPage(page);
      await admin.openUsers();
      await expect(page.getByText(/learners|2fa|reset/i).first()).toBeVisible();
      await admin.openPicCommittee();
      await admin.openAgencies();
    } finally {
      await context.close();
    }
  });
});
