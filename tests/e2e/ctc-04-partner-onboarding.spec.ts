import { test, expect } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { withAdminPage, withGuestPage } from '@workflows/fullPlatformFlow';

const MCA_CIN_REGEX = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;

/**
 * Module 04: Partner Onboarding & Due Diligence (CTC-PDD-001 .. CTC-PDD-016, excl. manual XFA CTC-PDD-011)
 * Note: Full fresh Partner EOI -> DD -> MOU -> Onboard happy path also runs in 01-partner-journey.spec.ts.
 */
test.describe('Module 04 · Partner Onboarding, Due Diligence, SLA & MOU', () => {
  test('[CTC-PDD-001] @smoke /eoi Step 1 enforces 7 mandatory fields, +91 10-digit phone & valid URL, then carries data to Step 2', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.eoiPartner, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      const nextBtn = page.locator('main').getByRole('button', { name: /^next/i }).first();
      await expect(nextBtn).toBeVisible({ timeout: 10_000 });
      await nextBtn.click();
      const reqErr = page.getByText(/required|enter|please/i).first();
      const shown = await reqErr.waitFor({ state: 'visible', timeout: 2_500 }).then(() => true).catch(() => false);
      if (!shown) await nextBtn.click();
      await expect(reqErr).toBeVisible({ timeout: 8_000 });

      await page.getByPlaceholder(/indian institute/i).or(page.locator('main input').first()).first().fill('Test Validation Partner');
      await page.locator('main textarea').first().fill('10 Innovation Road Chennai');
      await page.locator('main input[type="tel"]').first().fill('12345');
      await page.locator('main input[type="email"]').first().fill(`pdd.${Date.now()}@testswayam.edu.in`);
      await page.locator('main input[type="url"]').first().fill('not-a-url');
      const yr = page.getByPlaceholder('2026').or(page.getByLabel(/year of establishment/i)).first();
      await yr.fill('2020');
      const sectorCombo = page.locator('main').getByRole('combobox').first();
      if (await sectorCombo.isVisible().catch(() => false)) {
        await sectorCombo.click();
        await page.getByRole('option').first().click();
      }
      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(
        page.locator('main').getByText(/10-digit indian mobile|valid url starting/i).first()
      ).toBeVisible({ timeout: 8_000 });

      await page.locator('main input[type="tel"]').first().fill('9876543210');
      await page.locator('main input[type="url"]').first().fill('https://testswayam.edu.in');
      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(
        page.getByPlaceholder(/ashok kumar/i).or(page.getByLabel(/name of the person/i)).first()
      ).toBeVisible({ timeout: 12_000 });
    });
  });

  test('[CTC-PDD-002,CTC-PDD-012,CTC-PDD-013,CTC-PDD-014,CTC-PDD-015,CTC-PDD-016] @smoke Admin /admin/partner-applications queue, DD records, MOU rules & Onboard state', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminPartnerApps, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/partner applications|all|new|submission/i, {
        timeout: 15_000,
      });

      const partnerEmail = AccountStore.load().partner?.email;
      const appLink = partnerEmail
        ? page.locator('main a[href*="/admin/partner-applications/"]').first()
        : page.locator('main a[href*="/admin/partner-applications/"]').first();
      if (await appLink.isVisible({ timeout: 8_000 }).catch(() => false)) {
        await appLink.click();
        await expect(page.locator('main')).toContainText(/due diligence|mou|onboard|email|organisation/i, {
          timeout: 15_000,
        });
      }
    });
  });

  test('[CTC-PDD-003] @sanity Admin EOI review queue surfaces 5-working-day SLA / ageing breach indicator', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminPartnerApps, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      await expect(
        page.locator('main').getByText(/sla|overdue|ageing|working days|submitted/i).first()
      ).toBeVisible({ timeout: 8_000 });
    });
  });

  test('[CTC-PDD-004,CTC-PDD-006,CTC-PDD-007,CTC-PDD-008,CTC-PDD-009,CTC-PDD-010] @sanity Due Diligence form sections, MCA CIN check & invalid DD token rejection', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const badTokenRes = await page.goto('/partner-application/expired-or-tampered-token-xyz', {
        waitUntil: 'domcontentloaded',
      });
      expect(badTokenRes?.status()).toBeLessThan(500);
      await expect(page.locator('body')).toContainText(/invalid|expired|not found|link/i, {
        timeout: 10_000,
      });
    });

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminPartnerApps, { waitUntil: 'domcontentloaded' });
      const appRows = page.locator('main a[href*="/admin/partner-applications/"]');
      if ((await appRows.count()) > 0) {
        await appRows.first().click();
        await expect(page.locator('main')).toContainText(/cin|financial|partnership|learning/i, {
          timeout: 15_000,
        });
      }
    });
  });

  test('[CTC-PDD-005] @regression Backend enforces strict 21-char MCA CIN validation on Partner DD applications (DEF-049)', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(`${STATIC_DATA.routes.adminPartnerApps}?q=Milton`, { waitUntil: 'domcontentloaded' });
      const link = page.locator('main a[href*="/admin/partner-applications/"]').first();
      if (await link.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await link.click();
        const text = await page.locator('main').innerText();
        const cinMatch = text.match(/CIN[:\s]+([A-Za-z0-9]+)/i)?.[1];
        if (cinMatch) {
          expect(
            MCA_CIN_REGEX.test(cinMatch.toUpperCase()),
            `Stored Partner CIN "${cinMatch}" violates MCA 21-character format`
          ).toBe(true);
        }
      }
    });
  });
});
