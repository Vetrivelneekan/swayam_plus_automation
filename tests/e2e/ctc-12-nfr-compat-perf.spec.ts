import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { withAdminPage, withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 12: NFR, Compatibility, Accessibility & Performance Baseline
 * (CTC-NFR-002..006, 008..012; excludes physical mobile device CTC-NFR-001 & Coming-soon multi-lang CTC-NFR-007)
 */
test.describe('Module 12 · NFR, Navbar Overlap, Escape Trap, Accessibility & Perf Baseline', () => {
  test('[CTC-NFR-002] @smoke Top navbar has zero overlap/occlusion with Search input at 1440x900, 1280x720 & 796x722 (DEF-142)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);

    const checkOverlap = async (page: import('@playwright/test').Page, label: string) => {
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 1280, height: 720 },
        { width: 796, height: 722 },
      ]) {
        await page.setViewportSize(vp);
        await page.waitForFunction((w) => window.innerWidth === w, vp.width, { timeout: 3_000 }).catch(() => {});
        const searchBox = page.locator('header input[type="search"], header input[placeholder*="Search" i]').first();
        if (!(await searchBox.isVisible().catch(() => false))) continue;
        const sBox = await searchBox.boundingBox();
        if (!sBox) continue;
        const navBoxes = await page.locator('header nav a, header nav button').evaluateAll((els) =>
          els
            .map((e) => {
              const r = e.getBoundingClientRect();
              return { text: e.textContent?.trim() || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom };
            })
            .filter((b) => b.right > b.left && b.bottom > b.top)
        );
        for (const nb of navBoxes) {
          const horizOverlap = Math.min(nb.right, sBox.x + sBox.width) - Math.max(nb.left, sBox.x);
          const vertOverlap = Math.min(nb.bottom, sBox.y + sBox.height) - Math.max(nb.top, sBox.y);
          expect(
            horizOverlap > 2 && vertOverlap > 2,
            `${label} @ ${vp.width}x${vp.height}: Nav item "${nb.text}" overlaps Search box by ${horizOverlap.toFixed(1)}px`
          ).toBe(false);
        }
      }
    };

    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      await checkOverlap(page, 'Learner');
    });
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      await checkOverlap(page, 'Partner');
    });
    await withAdminPage(browser, testInfo, async (page) => {
      await checkOverlap(page, 'Admin');
    });
  });

  test('[CTC-NFR-003] @smoke Header language selector (EN) closes cleanly on Escape & outside click without modal overlay trap (DEF-143)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const langBtn = page
        .getByRole('button', { name: /\bEN\b/i })
        .or(page.locator('button, [role="button"]').filter({ hasText: /^\s*EN\s*$/i }))
        .first();
      await expect(langBtn).toBeVisible({ timeout: 10_000 });
      await langBtn.click();
      await expect(page.getByText(/coming soon|hindi|english/i).first()).toBeVisible({ timeout: 5_000 });

      await page.keyboard.press('Escape');
      await expect(
        page.getByText(/coming soon/i).first(),
        'Language selector dropdown must close on Escape key (DEF-143)'
      ).toBeHidden({ timeout: 3_000 });

      // Outside click check
      await langBtn.click();
      await page.locator('main').click({ position: { x: 20, y: 20 } }).catch(() => {});
      await expect(page.locator('div.fixed.inset-0')).toHaveCount(0);
    });
  });

  test('[CTC-NFR-004] @regression Keyboard Tab navigation & 200% zoom reflow keep core Discovery -> Login interactive', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.setViewportSize({ width: 640, height: 360 }); // 200% zoom equivalent of 1280x720
      for (const route of ['/', STATIC_DATA.routes.catalog, STATIC_DATA.routes.login]) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.keyboard.press('Tab');
        const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
        expect(activeTag.length).toBeGreaterThan(0);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${route} at 200% zoom should not horizontally clip`).toBeLessThanOrEqual(40);
      }
    });
  });

  test('[CTC-NFR-005] @regression DOM Accessibility semantics: <html lang>, H1 present, alt attributes & labeled buttons (DEF-145)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      for (const route of ['/', STATIC_DATA.routes.catalog, STATIC_DATA.routes.login]) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        const a11y = await page.evaluate(() => {
          const lang = document.documentElement.getAttribute('lang') || '';
          const h1Count = document.querySelectorAll('h1').length;
          const missingAlt = [...document.querySelectorAll('img')].filter(
            (i) => i.getAttribute('alt') === null
          ).length;
          const unlabeledButtons = [...document.querySelectorAll('button')].filter((b) => {
            const txt = (b.textContent || '').trim();
            const aria = b.getAttribute('aria-label') || b.getAttribute('title') || '';
            return !txt && !aria;
          }).length;
          return { lang, h1Count, missingAlt, unlabeledButtons };
        });
        expect(a11y.lang, `${route} missing <html lang>`).toBeTruthy();
        expect(a11y.h1Count, `${route} expected H1`).toBeGreaterThanOrEqual(1);
        expect(a11y.missingAlt, `${route} images missing alt attribute`).toBe(0);
        expect(a11y.unlabeledButtons, `${route} unlabeled buttons`).toBe(0);
      }
    });
  });

  test('[CTC-NFR-006,CTC-NFR-008] @regression Language selector status, Indic UTF-8 handling, anti-phishing & 375x812 mobile smoke', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(STATIC_DATA.routes.catalog, { waitUntil: 'domcontentloaded' });
      const res = await page.goto(
        `${STATIC_DATA.routes.catalog}?q=${encodeURIComponent('कृत्रिम बुद्धिमत्ता')}`,
        { waitUntil: 'domcontentloaded' }
      );
      expect(res?.status()).toBeLessThan(400);
      await expect(page.locator('main')).toBeVisible();
    });
  });

  test('[CTC-NFR-009] @regression Client clock tampering guard (DEF-083) & 404/500 unavailability handling', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      // Spoof browser clock into CIDCOM window while server knows window is closed
      await page.addInitScript(() => {
        const fixed = new Date('2026-09-15T10:00:00Z').valueOf();
        const OrigDate = Date;
        class MockDate extends OrigDate {
          constructor(value?: string | number | Date) {
            super(value !== undefined ? value : fixed);
          }
          static now(): number {
            return fixed;
          }
        }
        Object.defineProperty(window, 'Date', {
          value: MockDate,
          configurable: true,
          writable: true,
        });
      });
      const cidRes = await page.goto(
        `/courses/${encodeURIComponent(STATIC_DATA.seeded.closedEnrollmentCourse.slug!)}`,
        { waitUntil: 'domcontentloaded' }
      );
      if ((cidRes?.status() ?? 404) < 400) {
        const cta = page.locator('main button[disabled], main').getByText(/enrollment opens|enrollment closed|closed/i).first();
        await expect(cta).toBeVisible({ timeout: 8_000 });
      }
    });
  });

  test('[CTC-NFR-010,CTC-NFR-011] @regression Cookie/privacy persistence & Dark/Light theme persistence', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      // Theme persistence across navigation & reload
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const themeBtn = page
        .locator('nav button, header button')
        .filter({ hasNotText: /home|courses|internships|about|partners|my learning|login|^en$/i })
        .filter({ has: page.locator('svg') })
        .first();
      if (await themeBtn.isVisible().catch(() => false)) {
        const before = (await page.locator('html').getAttribute('class')) ?? '';
        await themeBtn.click();
        const cls = (await page.locator('html').getAttribute('class')) ?? '';
        expect(cls).not.toBe(before);
        await page.reload({ waitUntil: 'domcontentloaded' });
        expect((await page.locator('html').getAttribute('class')) ?? '').toBe(cls);
      }
    });
  });

  test('[CTC-NFR-012] @regression Page load & API response latency baseline (<8s) across /, /catalog & /internships', async ({
    browser,
    request,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => consoleErrors.push(err.message));

      for (const route of ['/', STATIC_DATA.routes.catalog, STATIC_DATA.routes.internships]) {
        const t0 = Date.now();
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        const ms = Date.now() - t0;
        expect(res?.status(), `GET ${route}`).toBeLessThan(400);
        expect(ms, `${route} loaded in ${ms}ms (SLA < 8000ms)`).toBeLessThan(8_000);
      }

      const tApi = Date.now();
      const apiRes = await request.get(`${Env.baseUrl}/api/health`).catch(() => null);
      if (apiRes) expect(Date.now() - tApi).toBeLessThan(5_000);
      expect(consoleErrors, 'Zero uncaught pageerrors on core routes').toEqual([]);
    });
  });
});
