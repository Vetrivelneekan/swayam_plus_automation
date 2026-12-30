import { test, expect } from '@playwright/test';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { DashboardPage } from '@pages/DashboardPage';
import { LoginPage } from '@pages/LoginPage';
import { STATIC_DATA } from '@data/staticData';
import { ensureFreshRoleContext, performOtpAndTotpLogin } from '@utils/sessionHelper';

test.describe('@learner @regression SWAYAM Plus Expanded Learner, Catalog & Public Pillar Regression Suite', () => {
  test('@learner @regression [TC-CAT-001..045, TC-L-021..039] Catalog 6 Filter Accordions, Free vs Paid GST, Pagination, XSS & Course Detail Tabs', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const catalog = new CatalogPage(page);
      const details = new CourseDetailsPage(page);

      await catalog.open();
      await catalog.verifyAllFilterControlsAndCollections();

      for (const [label, url] of [
        ['Free filter', '/catalog?free=true'],
        ['Paid filter', '/catalog?free=false'],
        ['Hindi filter', '/catalog?language=Hindi'],
        ['UGC Validated campaign', '/collections/ugc-validated-courses'],
      ]) {
        const res = await page.goto(url, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), label).toBe(200);
        expect(await page.locator('main a[href*="/courses/"]').count(), label).toBeGreaterThanOrEqual(1);
      }

      // 12-per-page limit & out-of-range page boundary + page 1 vs page 2 distinctness
      await page.goto('/catalog?page=1', { waitUntil: 'domcontentloaded' });
      const p1 = await page.locator('main a[href*="/courses/"]').allInnerTexts();
      expect(p1.length).toBeLessThanOrEqual(12);
      await page.goto('/catalog?page=2', { waitUntil: 'domcontentloaded' });
      const p2 = await page.locator('main a[href*="/courses/"]').allInnerTexts();
      if (p1.length > 0 && p2.length > 0) expect(p1[0]).not.toBe(p2[0]);

      await page.goto('/catalog?page=9999', { waitUntil: 'domcontentloaded' });
      expect(await page.locator('body').innerText()).not.toMatch(/TypeError|ReferenceError|500 Internal/i);

      // Case-insensitive search + XSS query safety
      await catalog.searchFor('icc');
      const lowCount = await page.locator('a[href*="/courses/"]').count();
      await catalog.searchFor('ICC');
      expect(await page.locator('a[href*="/courses/"]').count()).toBe(lowCount);

      let dialogFired = false;
      page.once('dialog', () => {
        dialogFired = true;
      });
      await page.goto(`${STATIC_DATA.routes.catalog}?q=${encodeURIComponent('<script>alert(1)</script>')}`, {
        waitUntil: 'domcontentloaded',
      });
      expect(dialogFired).toBe(false);

      // Course detail 4 tabs & Paid pricing visibility
      await page.goto('/courses/icc-action-dynamics', { waitUntil: 'domcontentloaded' });
      await details.verifyAllCourseDetailTabs();

      await page.goto('/collections/ugc-validated-courses', { waitUntil: 'domcontentloaded' });
      const paidHref = await page.locator('main a[href*="/courses/"]').first().getAttribute('href');
      if (paidHref) {
        await page.goto(paidHref, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/₹[\d,]+|FREE/i);
      }
    } finally {
      await ctx.close();
    }
  });

  test('@learner @regression [TC-LRNPROF-001..040, TC-INTRN-240..280, TC-PRE-038] Learner Dashboard, 5 Profile Sections, Consent Opt-Out & Experience Date Guard', async ({
    browser,
  }) => {
    const lCtx = await ensureFreshRoleContext(browser, 'learner');
    const eCtx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const lp = await lCtx.newPage();
      const ep = await eCtx.newPage();
      const dashboard = new DashboardPage(lp);

      await dashboard.verifyAllMenusAndProfileSections();
      await lp.goto(STATIC_DATA.routes.dashboardProfile, { waitUntil: 'domcontentloaded' });
      await expect(lp.locator('main')).toContainText(/APAAR ID/i);

      await lp.goto(STATIC_DATA.routes.dashboardInternships, { waitUntil: 'domcontentloaded' });
      const turnOnVisible = await lp.getByRole('button', { name: /Turn on internships/i }).first().isVisible({ timeout: 3_000 }).catch(() => false);

      // Use isolated static opted-in learner if cached learner has internships turned off
      let intPage = lp;
      let staticIntCtx: import('@playwright/test').BrowserContext | null = null;
      if (turnOnVisible && process.env.STATIC_LEARNER_EMAIL) {
        staticIntCtx = await browser.newContext(defaultContextOptions());
        intPage = await staticIntCtx.newPage();
        await performOtpAndTotpLogin(intPage, 'learner', process.env.STATIC_LEARNER_EMAIL, STATIC_DATA.routes.dashboardInternships);
      }

      try {
        await expect(intPage.locator('main')).toContainText(/Sharing with employers/i);
        await expect(intPage.getByRole('button', { name: /Withdraw consent/i })).toBeVisible();

        for (const tabRe of [/^Saved/i, /^Applied/i, /^Past/i]) {
          const tabBtn = intPage.locator('main button').filter({ hasText: tabRe }).first();
          if (await tabBtn.isVisible().catch(() => false)) {
            await tabBtn.click();
          }
        }

        // Let Employers Find Me opt-out toggle parity + clean restoration
        const findCb = intPage
          .locator('label')
          .filter({ hasText: /Let employers find me/i })
          .locator('button[role="checkbox"]')
          .first();
        if (await findCb.isVisible().catch(() => false)) {
          const initialChecked = (await findCb.getAttribute('aria-checked')) === 'true';
          if (!initialChecked) {
            await findCb.click();
            await intPage.waitForTimeout(800);
          }
          await findCb.click();
          await intPage.waitForTimeout(1000);
          await ep.goto('/employer/talent-search?states=Tamil+Nadu', { waitUntil: 'domcontentloaded' });
          await expect(ep.locator('main')).not.toContainText(/Test Jaya/i);
          // Restore ON cleanly
          await findCb.click();
          await intPage.waitForTimeout(800);
        }

        // Experience future date guard (TC-INTRN-270)
        const editExpBtn = intPage.getByRole('button', { name: /Edit experience/i }).first();
        if (await editExpBtn.isVisible().catch(() => false)) {
          await editExpBtn.click();
          const dlg = intPage.getByRole('dialog').first();
          await expect(dlg).toBeVisible();
          await dlg.getByRole('button', { name: /add role/i }).click();
          const maxMonth = await dlg.locator('input[name="fromMonth"]').getAttribute('max');
          expect(maxMonth).toMatch(/^20\d{2}-\d{2}$/);
          await dlg.locator('input[name="organisation"]').fill('Future Date Block Corp');
          await dlg.locator('input[name="title"]').fill('Intern');
          await dlg.locator('input[name="fromMonth"]').fill('2028-05');
          await dlg.getByRole('button', { name: /save role/i }).click();
          await expect(dlg).toContainText(/No experience yet/i);
          await intPage.keyboard.press('Escape');
        }
      } finally {
        if (staticIntCtx) await staticIntCtx.close();
      }
    } finally {
      await eCtx.close();
      await lCtx.close();
    }
  });

  test('@learner @regression [TC-INTRNPUB-001..045, TC-CONT-009..011, TC-PUB-001..025] Public Internships Parity, Auth Negative, Contact & Legal Compliance', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const dashboard = new DashboardPage(page);
      const login = new LoginPage(page);

      await dashboard.verifyPublicInternshipsFiltersAndGuards();

      // Summary card vs Detail page closing date parity across top 3 listings
      await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      const cards = await page.evaluate(() =>
        Array.from(document.querySelectorAll('main a[href*="/internships/"]'))
          .slice(0, 3)
          .map((a) => ({
            href: a.getAttribute('href') || '',
            text: ((a.closest('article, div') as HTMLElement | null)?.innerText || '').replace(/\s+/g, ' '),
          }))
      );
      for (const card of cards) {
        const cardDate = card.text.match(/([0-9]{1,2}\s+[A-Za-z]+\s+202[6-9])/)?.[1];
        if (cardDate && card.href) {
          await page.goto(card.href, { waitUntil: 'domcontentloaded' });
          await expect(page.locator('main')).toContainText(cardDate);
        }
      }

      // Guest Save for later redirects cleanly to /login
      await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      const saveBtn = page.locator('main button[aria-label*="Save" i], main button:has-text("Save")').first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click();
        await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
      }

      // Login invalid email validation
      await login.open();
      await login.submitEmail('invalid-email-format');
      await login.expectInvalidEmailValidation();

      // Contact form negatives + legal links & HEI/partners pages
      await page.goto(STATIC_DATA.routes.contactPublic, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/pmu-sp@swayam2\.ac\.in/i);
      await page.locator('main button:has-text("Submit")').first().click();
      await expect(page.locator('main')).toContainText(/required|enter|valid|agree/i);
      await page.locator('main input[type="email"]').first().fill('bad@test');
      await page.locator('main button:has-text("Submit")').first().click();
      await expect(page.locator('main')).toContainText(/Enter a valid email address/i);

      for (const pubRoute of ['/privacy-policy', '/honor-code', '/terms-of-use', '/refund-policy', '/accessibility', '/hei', '/partners']) {
        const res = await page.goto(pubRoute, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), pubRoute).toBe(200);
        const a11y = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          h1Count: document.querySelectorAll('h1').length,
        }));
        expect(a11y.lang).toBe('en');
        expect(a11y.h1Count).toBe(1);
      }
    } finally {
      await ctx.close();
    }
  });
});
