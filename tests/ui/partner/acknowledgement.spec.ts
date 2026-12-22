import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { PartnerPage } from '@pages/PartnerPage';

test.describe('Partner Change Requests & Acknowledgements', () => {
  test('[REQ-PRT-002] Partner course-changes & integration tabs load cleanly', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'partner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Partner 2FA first');
      const partner = new PartnerPage(page);
      await partner.openCourseChanges();
      await expect(page.getByText(/change|review|triage/i).first()).toBeVisible();
      await partner.openIntegration();
      await expect(page.getByText(/webhook|api access|learner sign-in/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
