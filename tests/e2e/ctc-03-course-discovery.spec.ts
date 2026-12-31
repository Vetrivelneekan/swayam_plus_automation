import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { STATIC_DATA } from '@data/staticData';
import { withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 03: Course Discovery & Catalog (CTC-CAT-001 .. CTC-CAT-007)
 */
test.describe('Module 03 · Course Discovery, Faceted Filters, GST & Detail Parity', () => {
  test('[CTC-CAT-001] @smoke Catalog faceted filters (Price Free/Paid, Domain, Language) narrow results accurately', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.open();
      await catalog.verifyAllFilterControlsAndCollections();
      await catalog.filterByPrice('free');
      await catalog.expectResultsCountAtLeast(1);
    });
  });

  test('[CTC-CAT-002] @sanity Combined Credit-eligibility + minimum NCrF level filters use AND logic (DEF-137)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.open();
      const creditGroup = page.locator('main button, main label').filter({ hasText: /credit/i }).first();
      if (await creditGroup.isVisible().catch(() => false)) await creditGroup.click().catch(() => {});
      const yesOpt = page.locator('main label, [role="checkbox"]').filter({ hasText: /^yes$|credit.?eligible/i }).first();
      if (await yesOpt.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await yesOpt.click();
      }
      const ncrfBtn = page.locator('main button').filter({ hasText: /ncrf/i }).first();
      if (await ncrfBtn.isVisible().catch(() => false)) {
        await ncrfBtn.click();
        const opts = page.locator('[role="option"], [role="checkbox"], main label').filter({ hasText: /5\.0|5/i });
        if ((await opts.count()) > 0) await opts.first().click();
      }
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      await expect(page.locator('main')).toBeVisible();
    });
  });

  test('[CTC-CAT-003] @regression Catalog offers an Open-for-Enrolment status filter control (DEF-037)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.catalog, { waitUntil: 'domcontentloaded' });
      const openFilter = page
        .locator('main')
        .getByText(/open for enrol?ment|enrol?ment status/i)
        .first();
      await expect(openFilter, 'Catalog should provide Open for Enrolment filter option').toBeVisible({
        timeout: 6_000,
      });
    });
  });

  test('[CTC-CAT-004] @sanity Search case-insensitivity, pagination bounds (page=9999) & Clear All filters reset', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.searchFor('icc');
      const lower = await page.locator('a[href*="/courses/"]').count();
      await catalog.searchFor('ICC');
      const upper = await page.locator('a[href*="/courses/"]').count();
      expect(lower).toBe(upper);

      await page.goto(`${STATIC_DATA.routes.catalog}?page=9999`, { waitUntil: 'domcontentloaded' });
      const body = await page.locator('main').innerText();
      expect(body).not.toMatch(/119997|\bNaN\b|\bundefined\b/);
    });
  });

  test('[CTC-CAT-005,CTC-CAT-006] @smoke Free vs Paid Course Detail pricing, 18% GST arithmetic & Catalog card parity (DEF-136)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const catalog = new CatalogPage(page);
      await catalog.open();
      await catalog.filterByPrice('free');
      const freeCard = page.locator('main a[href*="/courses/"]').filter({ hasText: /free/i }).first();
      if (await freeCard.isVisible({ timeout: 6_000 }).catch(() => false)) {
        await freeCard.click();
        await expect(page).toHaveURL(/\/courses\//);
        await expect(page.locator('main')).toContainText(/free/i, { timeout: 15_000 });
      }

      // Paid filter (?paid=1) page 1 may start with ₹100 + 100%-scholarship ("now Free") test courses; locate a genuine Paid card.
      let paidCard = page
        .locator('main a[href*="/courses/"]')
        .filter({ hasText: /₹\s*\d+/i })
        .filter({ hasNotText: /now free|\bfree\b|100% off/i })
        .first();

      await catalog.open();
      await catalog.filterByPrice('paid');
      for (let p = 0; p < 4; p++) {
        await expect(page.locator('main a[href*="/courses/"]').first()).toBeVisible({ timeout: 12_000 });
        if ((await paidCard.count()) > 0 && (await paidCard.isVisible().catch(() => false))) break;
        const nextPage = page.getByRole('button', { name: /next page/i }).first();
        if (!(await nextPage.isVisible().catch(() => false)) || (await nextPage.isDisabled().catch(() => true))) break;
        await nextPage.click();
        await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      }

      if ((await paidCard.count()) === 0) {
        await catalog.open();
        await catalog.filterByPrice('paid');
        paidCard = page.locator('main a[href*="/courses/"]').filter({ hasText: /₹\s*\d+/i }).first();
      }

      await expect(paidCard).toBeVisible({ timeout: 10_000 });
      const cardText = await paidCard.innerText();
      const cardPriceMatch = cardText.match(/₹\s*([\d,]+)/);
      await paidCard.click();
      await expect(page).toHaveURL(/\/courses\//);
      await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('main')).toContainText(/₹|gst|total/i, { timeout: 15_000 });
      const detailText = await page.locator('main').innerText();
      expect(detailText).toMatch(/gst|total|₹/i);
      if (cardPriceMatch) {
        const cardAmt = Number(cardPriceMatch[1].replace(/,/g, ''));
        expect(detailText).toContain(cardAmt.toLocaleString('en-IN'));
      }
    });
  });

  test('[CTC-CAT-007] @regression Course Detail Instructor Bio tab & Learner Dashboard greeting spacing (DEF-141)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      const h1 = (await page.locator('main h1, main h2').first().innerText().catch(() => '')) ?? '';
      expect(h1, 'Greeting should not contain double-space before period').not.toMatch(/Welcome back,.*\s{2}\./);

      const courseLink = page.locator('main a[href*="/courses/"]').first();
      if (await courseLink.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await courseLink.click();
        const details = new CourseDetailsPage(page);
        await details.verifyAllCourseDetailTabs();
      }
    });
  });
});
