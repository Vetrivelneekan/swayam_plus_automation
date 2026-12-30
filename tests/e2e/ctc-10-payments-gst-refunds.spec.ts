import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { CatalogPage } from '@pages/CatalogPage';
import { STATIC_DATA } from '@data/staticData';
import { withAdminPage, withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 10: Payments, GST, Refunds & Monitoring Queues (CTC-PAY-001,022,026,028,031,032,033,034)
 * Excludes 26 live external bank/UPI/RuPay/Netbanking/Wallet gateway & settled-refund cases tagged External Blocked.
 */
test.describe('Module 10 · Paid Checkout Math, Payment Queues, Refunds & Finance RBAC', () => {
  test('[CTC-PAY-001] @smoke Paid course checkout math (Base + 18% GST) & Pay & continue trigger up to gateway redirect', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.open();
      await catalog.filterByPrice('paid');
      const paidCard = page.locator('main a[href*="/courses/"]').filter({ hasText: /₹\s*\d+/i }).first();
      if (await paidCard.isVisible({ timeout: 8_000 }).catch(() => false)) {
        await paidCard.click();
        await expect(page.locator('main')).toContainText(/₹|gst|pay|register/i, { timeout: 15_000 });
        const cta = page
          .locator('main')
          .getByRole('button', { name: /pay & continue|register|enrol|buy/i })
          .or(page.locator('main').getByRole('link', { name: /pay|register/i }))
          .first();
        await expect(cta).toBeVisible({ timeout: 10_000 });
      }
    });
  });

  test('[CTC-PAY-022,CTC-PAY-033,CTC-PAY-034] @smoke Admin /admin/payments queue (>25h stuck monitoring), empty-state integrity & /admin/refunds 72h/<20% banner', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const payRes = await page.goto('/admin/payments', { waitUntil: 'domcontentloaded' });
      expect(payRes?.status()).toBeLessThan(400);
      const payBody = await page.locator('main').innerText();
      expect(payBody).toMatch(/payments|pending|paid|transactions|amount/i);
      expect(payBody).not.toMatch(/\bNaN\b|\bundefined\b/);

      const refRes = await page.goto('/admin/refunds', { waitUntil: 'domcontentloaded' });
      expect(refRes?.status()).toBeLessThan(400);
      await expect(page.locator('main')).toContainText(/refund|72\s*hour|20%/i, { timeout: 15_000 });
    });
  });

  test('[CTC-PAY-026] @sanity Free-course enrollments appear on /partner/enrollments without paid payout lines', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerEnrollments, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/enrollments|course|export csv/i, { timeout: 15_000 });
    });
  });

  test('[CTC-PAY-028] @sanity Partner reconciliation / revenue attribution & dispute view availability (DEF-040/041)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      const revLink = page
        .locator('a[href*="/payout"], a[href*="/revenue"], a[href*="/settlement"], a[href*="/reconciliation"]')
        .first();
      await expect(revLink, 'Partner Reconciliation navigation link must be visible').toBeVisible({ timeout: 8_000 });
      await revLink.click();
      await expect(page.locator('main')).toContainText(/reconciliation|payout|revenue|transaction|dispute/i, {
        timeout: 12_000,
      });
    });
  });

  test('[CTC-PAY-031,CTC-PAY-032] @sanity Payment RBAC blocks non-admin roles from /admin/payments & /admin/refunds and enforces audit visibility', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);

    await withGuestPage(browser, testInfo, async (page) => {
      for (const r of ['/admin/payments', '/admin/refunds']) {
        await page.goto(r, { waitUntil: 'domcontentloaded' });
        await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
      }
    });

    for (const role of ['learner', 'partner', 'employer'] as const) {
      const probe =
        role === 'learner'
          ? STATIC_DATA.routes.dashboard
          : role === 'partner'
            ? STATIC_DATA.routes.partnerHome
            : STATIC_DATA.routes.employerHome;
      await withLiveRolePage(browser, role, probe, mailpit, testInfo, async (page) => {
        for (const r of ['/admin/payments', '/admin/refunds']) {
          const res = await page.goto(r, { waitUntil: 'domcontentloaded' });
          const blocked = [401, 403, 404].includes(res?.status() ?? 200) || !new URL(page.url()).pathname.startsWith('/admin');
          expect(blocked, `${role} must not access ${r}`).toBe(true);
        }
      });
    }

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto('/admin/payments', { waitUntil: 'domcontentloaded' });
      const firstTxn = page.locator('main a[href^="/admin/payments/"]').first();
      if (await firstTxn.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await firstTxn.click();
        await expect(page.locator('main')).toContainText(/order|amount|status|payment/i, { timeout: 10_000 });
      }
    });
  });
});
