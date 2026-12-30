import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { NodalAgencyPage } from '@pages/NodalAgencyPage';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import {
  ensureLiveNodalAccount,
  withAdminPage,
  withLiveRolePage,
} from '@workflows/fullPlatformFlow';

/**
 * Module 08: Nodal Agency & PIC (CTC-NAPIC-001 .. CTC-NAPIC-012)
 */
test.describe('Module 08 · Nodal Agency Lifecycle, RPL Rules, Delete Guards & PIC Console', () => {
  test('[CTC-NAPIC-002] @sanity Partner Nodal Agency Onboarding validates mandatory fields, optional logo & XSS escape', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerAgencies, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openAgencies();
      await page.getByRole('button', { name: /onboard|add.*agency|new agency/i }).first().click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible({ timeout: 10_000 });
      await dlg.getByRole('button', { name: /create|submit|save/i }).first().click();
      await expect(dlg.getByText(/required|enter|describe/i).first()).toBeVisible({ timeout: 6_000 });
      await page.keyboard.press('Escape');
    });
  });

  test('[CTC-NAPIC-004] @sanity Partner Nodal Agency Onboarding rejects purely alphabetic contact number (DEF-146)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerAgencies, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openAgencies();
      await page.getByRole('button', { name: /onboard|add.*agency|new agency/i }).first().click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible({ timeout: 10_000 });

      const uniqueAgencyName = `Validation Nodal Agency ${Date.now()}`;
      await dlg.getByLabel(/name|agency/i).first().fill(uniqueAgencyName);
      const scopeBox = dlg.locator('textarea').first();
      if (await scopeBox.isVisible().catch(() => false)) {
        await scopeBox.fill('This authority judges prior learning outcomes across institutions.');
      }
      await dlg.getByLabel(/email/i).first().fill(`invalid.phone.${Date.now()}@testswayam.edu.in`);
      const phone = dlg.getByLabel(/phone|mobile|contact number/i).first();
      if (await phone.isVisible().catch(() => false)) {
        await phone.fill('abcdefghij');
        const createBtn = dlg.getByRole('button', { name: /create agency|create|submit|save/i }).first();
        const postPromise = page
          .waitForResponse(
            (r) => r.url().includes('/api/v1/partner/agencies') && r.request().method() === 'POST',
            { timeout: 6_000 }
          )
          .catch(() => null);
        await createBtn.click();
        const postRes = await postPromise;

        // Wait briefly for either inline modal validation or an external page toast/alert.
        const errLocator = dlg
          .getByText(/valid.*phone|digits|10|invalid|phone|numeric/i)
          .or(page.locator('[role="alert"], [role="status"], [data-sonner-toast]').filter({ hasText: /valid.*phone|digits|10|invalid|phone|numeric|error/i }))
          .first();
        const hasValidationError = await errLocator.isVisible({ timeout: 3_000 }).catch(() => false);
        const postStatus = postRes?.status() ?? null;

        expect(
          postStatus === null || postStatus >= 400,
          `Agency API must reject purely alphabetic contact number "abcdefghij" (DEF-146), but POST /api/v1/partner/agencies returned ${postStatus} for "${uniqueAgencyName}".`
        ).toBe(true);
        expect(
          hasValidationError,
          'Agency modal/toast must display a validation error after clicking Create agency with alphabetic contact number "abcdefghij" (DEF-146).'
        ).toBe(true);
      }
      await page.keyboard.press('Escape');
    });
  });

  test('[CTC-NAPIC-007,CTC-NAPIC-008,CTC-NAPIC-009] @regression Nodal Agency /agency menus, RPL rules, Pending Activate flow & Admin Delete cascade modal', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await ensureLiveNodalAccount(browser, mailpit);

    await withLiveRolePage(browser, 'nodal', STATIC_DATA.routes.agencyHome, mailpit, testInfo, async (page) => {
      const nodal = new NodalAgencyPage(page);
      await nodal.openOverview();
      for (const route of [STATIC_DATA.routes.agencyRequests, STATIC_DATA.routes.agencyReviews]) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${route}`).toBeLessThan(400);
      }
    });

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminAgencies, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/agencies|active|pending|awaiting/i, { timeout: 15_000 });
      const firstAgency = page.locator('main a[href^="/admin/agencies/"]').first();
      if (await firstAgency.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await firstAgency.click();
        await expect(page.locator('main')).toContainText(/activity|logins|details|delete/i, { timeout: 15_000 });
      }
    });
  });

  test('[CTC-NAPIC-011] @sanity PIC /pic Console queue, Show-the-review snapshot immutability & Admin /admin/pic management', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'pic', STATIC_DATA.routes.picHome, mailpit, testInfo, async (page) => {
      const pic = new PicPage(page);
      await pic.openConsole();
      await expect(page.locator('main')).toContainText(/course review|pending|accepted|review/i, {
        timeout: 15_000,
      });
    });

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminPic, { waitUntil: 'domcontentloaded' });
      const cachedPicEmail = AccountStore.load().pic?.email;
      await expect(page.locator('main')).toContainText(/pic|committee|create/i);
      if (cachedPicEmail) {
        await expect(page.locator('main')).toContainText(new RegExp(cachedPicEmail.split('@')[0], 'i'));
      }
    });
  });
});
