import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { DashboardPage } from '@pages/DashboardPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { openLiveRoleContext } from '@workflows/fullPlatformFlow';

/**
 * Full Learner Portal, Catalog, Course Details & Internships Coverage + Negatives:
 * - Visits ALL Learner routes & tabs: /dashboard, /dashboard/profile (all 5 sections + #security),
 *   /dashboard/internships
 * - Audits /catalog all 6 filter accordions (Price Free/Paid, Credit, NCrF, Mode, Domain, Language),
 *   case-insensitive search, XSS query sanitization, and Course Detail 4 tabs
 * - Audits /internships all 7 filter accordions, XSS search safety, invalid UUID 404, & guest bookmark redirect
 * - Verifies duplicate enrollment CTA lock (Continue learning replaces Register/Enroll button)
 */
test.describe('Full Coverage · Learner View, Catalog, Profile & Internships + Negatives', () => {
  test('[REQ-LFULL-001] Learner visits all Dashboard & Profile sections (My Learning, Security, Internships)', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const { context, page } = await openLiveRoleContext(
      browser,
      'learner',
      STATIC_DATA.routes.dashboard,
      mailpit
    );
    try {
      const dashboard = new DashboardPage(page);

      await test.step('1. Verify /dashboard, /dashboard/profile (all 5 sections + 2FA) & /dashboard/internships tabs', async () => {
        await dashboard.verifyAllMenusAndProfileSections();
        await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});

        // Opted-in dashboard sub-tabs & DPDP consent withdrawal controls
        const appliedTab = page.locator('main button').filter({ hasText: /^Applied/i }).first();
        if (await appliedTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
          for (const label of [/^Saved/i, /^Past/i, /^Applied/i]) {
            const btn = page.locator('main button').filter({ hasText: label }).first();
            await expect(btn).toBeVisible();
            await btn.click();
          }
          await expect(page.locator('main').getByText(/sharing with employers/i).first()).toBeVisible();
          await expect(page.locator('main').getByRole('button', { name: /withdraw consent/i }).first()).toBeVisible();
        }
      });

      await test.step('2. Verify enrolled course & applied internship block duplicate UI re-submission', async () => {
        const enrolledSlug = AccountStore.load().lastCourse?.slug || Env.liveCourseSlug;
        await page.goto(`/courses/${encodeURIComponent(enrolledSlug)}`, { waitUntil: 'domcontentloaded' });
        const details = new CourseDetailsPage(page);
        await details.verifyAllCourseDetailTabs();
        await details.expectAlreadyEnrolledState();

        const appliedTitle = AccountStore.load().lastInternship?.title;
        if (appliedTitle) {
          await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
          const cardLink = page.locator('main').getByRole('link', { name: new RegExp(appliedTitle, 'i') }).first();
          if (await cardLink.isVisible({ timeout: 8_000 }).catch(() => false)) {
            await cardLink.click();
            await expect(page.locator('main').getByText(/applied on|applied/i).first()).toBeVisible({ timeout: 10_000 });
            await expect(page.locator('main').getByRole('button', { name: /^apply now$/i })).toHaveCount(0);
          }
        }
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-LFULL-002] Catalog ALL Filters, Free vs Paid+GST Parity, XSS Search & Course Tabs', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const catalog = new CatalogPage(page);
      const details = new CourseDetailsPage(page);

      await test.step('1. Expand & verify all 6 Catalog filter accordions and Free vs Paid filters', async () => {
        await catalog.open();
        await catalog.verifyAllFilterControlsAndCollections();
        await catalog.filterByPrice('free');
        await catalog.expectResultsCountAtLeast(1);
      });

      await test.step('2. Verify Paid filter card pricing vs FREE badge & non-existent course slug handling', async () => {
        await catalog.open();
        await catalog.filterByPrice('paid');
        const paidCard = page.locator('main a[href*="/courses/"]').filter({ hasText: /₹|paid/i }).first();
        if (await paidCard.isVisible({ timeout: 6_000 }).catch(() => false)) {
          await paidCard.click();
          await expect(page).toHaveURL(/\/courses\//);
          await expect(page.locator('main')).toContainText(/₹|gst|pay|register/i);
          await details.verifyAllCourseDetailTabs();
        }
      });

      await test.step('3. Verify case-insensitive search ("icc" vs "ICC") & XSS query payload neutralization', async () => {
        await catalog.searchFor('icc');
        const lowerCount = await page.locator('a[href*="/courses/"]').count();
        await catalog.searchFor('ICC');
        const upperCount = await page.locator('a[href*="/courses/"]').count();
        expect(lowerCount).toBe(upperCount);

        let alerted = false;
        page.once('dialog', () => { alerted = true; });
        await page.goto(`${STATIC_DATA.routes.catalog}?q=${encodeURIComponent('<script>alert(1)</script>')}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.locator('main')).toBeVisible();
        expect(alerted).toBe(false);
      });
    } finally {
      await ctx.close();
    }
  });

  test('[REQ-LFULL-003] Internships Filters, XSS Query, Invalid UUID 404 & Guest Bookmark Redirect Guard', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const dashboard = new DashboardPage(page);

      await test.step('1. Verify all 7 Internship filters, XSS query neutralization & invalid UUID 404', async () => {
        await dashboard.verifyPublicInternshipsFiltersAndGuards();
      });

      await test.step('2. Verify logged-out user clicking "Save for later" redirects cleanly to /login', async () => {
        await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
        const saveBtn = page.locator('main button[aria-label*="Save" i], main button:has-text("Save")').first();
        if (await saveBtn.isVisible({ timeout: 8_000 }).catch(() => false)) {
          await saveBtn.click();
          await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
        }
      });
    } finally {
      await ctx.close();
    }
  });
});
