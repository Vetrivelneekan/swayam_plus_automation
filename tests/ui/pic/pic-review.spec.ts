import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { PicPage } from '@pages/PicPage';

test.describe('PIC Committee Reviewer Portal', () => {
  test('[REQ-PIC-001] PIC review console renders queue & history', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'pic');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with PIC 2FA first');
      const pic = new PicPage(page);
      await pic.openConsole();
      await expect(page.getByText(/history|review|proposal/i).first()).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
