import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { NodalAgencyPage } from '@pages/NodalAgencyPage';

test.describe('Nodal Agency Portal', () => {
  test('[REQ-NOD-001] Agency overview, exemption requests & reviews pages render', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'nodal');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Nodal Agency 2FA first');
      const agency = new NodalAgencyPage(page);
      await agency.openOverview();
      await agency.openExemptionRequests();
      await agency.openEnrollmentReviews();
      await expect(page.getByText(/review|request|agency/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
