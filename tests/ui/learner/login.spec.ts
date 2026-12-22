import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';
import { openRoleContext } from '@fixtures/auth.fixture';
import { DashboardPage } from '@pages/DashboardPage';

test.describe('Learner Auth & Profile', () => {
  test('[REQ-LRN-001] Invalid email validation blocks OTP submission', async ({ loginPage }) => {
    await loginPage.open();
    await loginPage.submitEmail('invalid@@domain');
    await loginPage.expectInvalidEmailValidation();
  });

  test('[REQ-LRN-002] Static Learner can access dashboard, profile & optional 2FA section', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'learner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` first to populate playwright/.auth/learner.json');
      const dashboard = new DashboardPage(page);
      await dashboard.openDashboard();
      await dashboard.openProfile();
      await expect(page.getByText(/two-factor|security/i).first()).toBeVisible();
      if (Env.staticLearnerEmail) {
        await expect(page.getByText(Env.staticLearnerEmail).first()).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });
});
