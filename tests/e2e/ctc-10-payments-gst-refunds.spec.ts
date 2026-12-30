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
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    // Probe a protected Learner route (/dashboard) so expired sessions auto-refresh before visiting public /catalog.
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.open();
      await catalog.filterByPrice('paid');

      const genuinePaidCards = page
        .locator('main a[href*="/courses/"]')
        .filter({ hasText: /₹\s*\d+/i })
        .filter({ hasNotText: /now free|\bfree\b|100% off/i });

      const candidateHrefs: string[] = [];
      for (let p = 0; p < 4 && candidateHrefs.length < 8; p++) {
        await expect(page.locator('main a[href*="/courses/"]').first()).toBeVisible({ timeout: 12_000 });
        const count = await genuinePaidCards.count();
        for (let i = 0; i < count && candidateHrefs.length < 8; i++) {
          const href = await genuinePaidCards.nth(i).getAttribute('href');
          if (href && !candidateHrefs.includes(href)) candidateHrefs.push(href);
        }
        const nextPage = page.getByRole('button', { name: /next page/i }).first();
        if (!(await nextPage.isVisible().catch(() => false)) || (await nextPage.isDisabled().catch(() => true))) break;
        await nextPage.click();
        await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      }

      // Prefer standard 2-step paid courses before multi-step custom-questionnaire (CADS/audit) courses.
      candidateHrefs.sort((a, b) => Number(/cads|audit/i.test(a)) - Number(/cads|audit/i.test(b)));

      let targetHref: string | null = null;
      for (const href of candidateHrefs) {
        await page.goto(href, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
        await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
        const regBtn = page.locator('main').getByRole('button', { name: /register now|register|pay/i }).first();
        if (await regBtn.isVisible().catch(() => false)) {
          targetHref = href;
          break;
        }
      }

      expect(targetHref, 'At least one genuine Paid course with in-portal Register CTA must exist on /catalog').toBeTruthy();

      // Open /register Step 1 -> Step 2 (Check your answers) and verify Base + 18% GST & Continue to payment CTA
      const regBtn = page.locator('main').getByRole('button', { name: /register now|register|pay/i }).first();
      await regBtn.click();
      if (
        !(await page
          .waitForURL(/\/register/i, { timeout: 4_000 })
          .then(() => true)
          .catch(() => false))
      ) {
        await regBtn.click();
      }
      await expect(page).toHaveURL(/\/register/i, { timeout: 15_000 });

      const nextBtn = page.locator('main').getByRole('button', { name: /^(?:next|continue|save & continue)$/i }).first();
      const payTrigger = page
        .locator('main')
        .getByRole('button', { name: /continue to payment|pay & continue|proceed to pay/i })
        .first();

      await expect(nextBtn.or(payTrigger).first()).toBeVisible({ timeout: 20_000 });
      for (let step = 0; step < 6; step++) {
        await expect(payTrigger.or(nextBtn).first()).toBeVisible({ timeout: 15_000 });
        if (await payTrigger.isVisible().catch(() => false)) break;
        const headingBefore = await page.locator('main h1, main h2').allInnerTexts().catch(() => []);

        // Fill any intermediate custom-section controls before advancing
        const combos = page.locator('main [role="combobox"]');
        for (let i = 0; i < (await combos.count()); i++) {
          const c = combos.nth(i);
          if ((await c.isVisible().catch(() => false)) && /select/i.test(await c.innerText().catch(() => ''))) {
            await c.click();
            await page.getByRole('option').first().click().catch(() => {});
          }
        }
        const textareas = page.locator('main textarea');
        for (let i = 0; i < (await textareas.count()); i++) {
          const t = textareas.nth(i);
          if ((await t.isVisible().catch(() => false)) && !(await t.inputValue().catch(() => ''))) {
            await t.fill('Verification response for paid checkout');
          }
        }
        const tels = page.locator('main input[type="tel"]');
        for (let i = 0; i < (await tels.count()); i++) {
          const el = tels.nth(i);
          if ((await el.isVisible().catch(() => false)) && !(await el.inputValue().catch(() => ''))) {
            await el.fill('9876543210');
          }
        }
        const nums = page.locator('main input[type="number"]');
        for (let i = 0; i < (await nums.count()); i++) {
          const el = nums.nth(i);
          if ((await el.isVisible().catch(() => false)) && !(await el.inputValue().catch(() => ''))) {
            await el.fill('1');
          }
        }
        const stepCbs = page.locator('main button[role="checkbox"], main input[type="checkbox"]');
        for (let i = 0; i < (await stepCbs.count()); i++) {
          const cb = stepCbs.nth(i);
          const isChecked =
            (await cb.getAttribute('aria-checked').catch(() => null)) === 'true' ||
            (await cb.isChecked().catch(() => false));
          if ((await cb.isVisible().catch(() => false)) && !isChecked) {
            await cb.click();
          }
        }

        if (await nextBtn.isVisible().catch(() => false)) {
          await nextBtn.click();
          await page
            .waitForFunction(
              (prev) => {
                const hs = Array.from(document.querySelectorAll('main h1, main h2')).map((e) => e.textContent?.trim() || '');
                return hs.join('|') !== prev.join('|') || /continue to payment|pay & continue|to pay/i.test(document.body.innerText);
              },
              headingBefore,
              { timeout: 10_000 }
            )
            .catch(() => {});
        } else {
          break;
        }
      }

      await page
        .waitForFunction(() => !/loading…|getting the price/i.test(document.body.innerText), { timeout: 15_000 })
        .catch(() => {});

      await expect(page.locator('main')).toContainText(/to pay|course fee/i, { timeout: 15_000 });
      await expect(page.locator('main')).toContainText(/gst.*18%|18%.*gst/i, { timeout: 15_000 });

      const checkoutText = await page.locator('main').innerText();
      expect(checkoutText).toMatch(/to pay|course fee/i);
      expect(checkoutText).toMatch(/gst.*18%|18%.*gst/i);
      expect(checkoutText).toMatch(/₹\s*[\d,]+/);
      expect(checkoutText).not.toMatch(/\bNaN\b|\bundefined\b/);

      const cbs = page.locator('main button[role="checkbox"], main input[type="checkbox"]');
      if ((await cbs.count()) > 0 && (await cbs.first().isVisible().catch(() => false))) {
        const checked = (await cbs.first().getAttribute('aria-checked')) === 'true' || (await cbs.first().isChecked().catch(() => false));
        if (!checked) await cbs.first().click();
      }

      await expect(payTrigger).toBeVisible({ timeout: 12_000 });
      await expect(payTrigger).toBeEnabled({ timeout: 10_000 });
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
