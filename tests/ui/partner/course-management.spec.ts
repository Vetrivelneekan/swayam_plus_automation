import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { PartnerPage } from '@pages/PartnerPage';

test.describe('Partner Course Management', () => {
  test('[REQ-PRT-001] Partner courses, proposals & agencies views load', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'partner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Partner 2FA first');
      const partner = new PartnerPage(page);
      await partner.openHome();
      await partner.openCourses();
      await expect(page.getByText(/KT Demo Cloud & AI Foundations|ICC Action Dynamics/i).first()).toBeVisible();
      await partner.openProposals();
      await partner.openAgencies();
    } finally {
      await context.close();
    }
  });
});
