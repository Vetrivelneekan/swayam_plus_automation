import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { EmployerPage } from '@pages/EmployerPage';
import { STATIC_DATA } from '@data/staticData';

test.describe('Employer Portal & EOI Validations', () => {
  test('[REQ-EMP-001] Employer EOI rejects public email domains (Gmail/Yahoo)', async ({ page }) => {
    await page.goto(STATIC_DATA.routes.eoiEmployer, { waitUntil: 'domcontentloaded' });
    const emailInput = page.locator('input[type="email"]').first();
    await expect(emailInput).toBeVisible();
    await emailInput.fill('someone@gmail.com');
    const nextBtn = page.getByRole('button', { name: /continue|next/i }).first();
    await nextBtn.click();
    await expect(page.getByText(/company|corporate|work email|gmail|domain/i).first()).toBeVisible();
  });

  test('[REQ-EMP-002] Authenticated Employer portal & Talent Search render', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'employer');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run auth:setup` with Employer 2FA first');
      const emp = new EmployerPage(page);
      await emp.openOverview();
      await emp.openNewListing();
      await emp.openTalentSearch();
    } finally {
      await context.close();
    }
  });
});
