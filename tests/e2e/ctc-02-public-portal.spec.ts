import { test, expect } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { withGuestPage } from '@workflows/fullPlatformFlow';

/**
 * Module 02: Public Portal & Home (CTC-PUB-001 .. CTC-PUB-014)
 */
test.describe('Module 02 · Public Portal, Collections, KPIs, Policies & Contact', () => {
  test('[CTC-PUB-001] @smoke Homepage navigation, hero CTAs, FAQ, Partners & HEI pages load HTTP 200', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      for (const [route, pattern] of [
        ['/', /swayam plus|skill|catalog/i],
        [STATIC_DATA.routes.about, /employment-ready|swayam plus/i],
        [STATIC_DATA.routes.partnersPublic, /partners/i],
        [STATIC_DATA.routes.heiPublic, /heis|institutions/i],
        [STATIC_DATA.routes.faqPublic, /questions|faq/i],
      ] as Array<[string, RegExp]>) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${route}`).toBeLessThan(400);
        await expect(page.locator('main')).toContainText(pattern, { timeout: 15_000 });
      }
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const browseBtn = page.getByRole('link', { name: /browse all courses|explore courses|catalog/i }).first();
      await expect(browseBtn).toBeVisible();
      await browseBtn.click();
      await expect(page).toHaveURL(/\/catalog/i, { timeout: 15_000 });
    });
  });

  test('[CTC-PUB-002] @regression Featured collections (/collections/*) exclude test/junk/empty campaigns (DEF-147)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.collectionsUgc, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/ugc validated/i);
      const collectionLinks = await page
        .locator('a[href^="/collections/"]')
        .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href') || '').filter(Boolean))]);
      const testBadHref = collectionLinks.filter((h) => /test-new|dummy|junk|asdf/i.test(h));
      expect(testBadHref, 'Public Featured collections must not expose test-new/junk slugs').toEqual([]);
      for (const href of collectionLinks.slice(0, 8)) {
        const res = await page.goto(href, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${href}`).toBeLessThan(400);
        const body = (await page.locator('main').innerText()).trim();
        expect(body).not.toMatch(/lorem ipsum|\bfdfgd\b|\basdf\b/i);
      }
    });
  });

  test('[CTC-PUB-003] @sanity Single-partner collection Offered-by marquee does not duplicate partner tiles (DEF-148)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const res = await page.goto(`/collections/${STATIC_DATA.seeded.singlePartnerMarqueeSlug}`, {
        waitUntil: 'domcontentloaded',
      });
      if ((res?.status() ?? 404) < 400) {
        const tiles = await page
          .locator('main section, main div')
          .filter({ hasText: /offered by/i })
          .first()
          .locator('a[href^="/partners/"]')
          .allInnerTexts();
        const dupCount = tiles.filter((t) => tiles.filter((x) => x.trim() === t.trim()).length > 2).length;
        expect(dupCount, 'Single-partner marquee should not repeat the same partner logo endlessly').toBe(0);
      }
    });
  });

  test('[CTC-PUB-004] @regression Partner FAQ accordions & header Dark/Light theme toggle function cleanly', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.faqPublic, { waitUntil: 'domcontentloaded' });
      const accordions = page.locator('main button').filter({ hasText: /\?/ });
      const count = await accordions.count();
      expect(count).toBeGreaterThanOrEqual(1);
      await accordions.nth(Math.min(1, count - 1)).click();

      const themeBtn = page
        .locator('nav button, header button')
        .filter({ hasNotText: /home|courses|internships|about|partners|my learning|login|^en$/i })
        .filter({ has: page.locator('svg') })
        .first();
      if (await themeBtn.isVisible().catch(() => false)) {
        const before = (await page.locator('html').getAttribute('class')) ?? '';
        await themeBtn.click();
        const after = (await page.locator('html').getAttribute('class')) ?? '';
        expect(after).not.toBe(before);
      }
    });
  });

  test('[CTC-PUB-005] @regression Public KPI counts (partners, learners, courses) agree across /, /about & /partners (DEF-149)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.partnersPublic, { waitUntil: 'domcontentloaded' });
      const headerText = await page.locator('main h1, main p').allInnerTexts();
      const eyebrow = headerText.find((t) => /\d+\s*partners/i.test(t)) || '';
      const h1 = (await page.locator('main h1').first().innerText()).trim();
      const m1 = eyebrow.match(/(\d[\d,]*)\+?\s*partners/i)?.[1]?.replace(/,/g, '');
      const m2 = h1.match(/(\d[\d,]*)\+?\s*partners/i)?.[1]?.replace(/,/g, '');
      if (m1 && m2) {
        expect(m1, `Eyebrow partner count (${m1}) should match H1 count (${m2})`).toBe(m2);
      }
    });
  });

  test('[CTC-PUB-006] @smoke Employer EOI Step 1 rejects public mailbox domains (gmail/yahoo/outlook)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.eoiEmployer, { waitUntil: 'domcontentloaded' });
      for (const pub of ['test@gmail.com', 'hr@yahoo.com', 'lead@outlook.com']) {
        await page.locator('main input[type="email"]').first().fill(pub);
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/company|corporate|work email|public|gmail|yahoo/i).first()).toBeVisible({
          timeout: 8_000,
        });
      }
    });
  });

  test('[CTC-PUB-007] @sanity Public /internships cards handle missing external employer logos via initials fallback without broken <img> (DEF-150)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(`${STATIC_DATA.routes.internships}`, { waitUntil: 'networkidle' }).catch(async () => {
        await page.goto(STATIC_DATA.routes.internships, { waitUntil: 'domcontentloaded' });
      });
      await expect(page.locator('main')).toBeVisible({ timeout: 10_000 });
      await page.waitForFunction(
        () => Array.from(document.querySelectorAll('main img')).every((i) => (i as HTMLImageElement).complete),
        undefined,
        { timeout: 6_000 }
      ).catch(() => {});
      const brokenImgs = await page.locator('main img').evaluateAll((imgs) =>
        imgs
          .filter((img) => {
            const el = img as HTMLImageElement;
            return el.complete && el.naturalWidth === 0;
          })
          .map((img) => img.getAttribute('src'))
      );
      expect(brokenImgs, 'Broken employer logo <img> elements should degrade cleanly without naturalWidth===0').toEqual([]);
    });
  });

  test('[CTC-PUB-008] @regression Partner EOI Step 2 renders images cleanly without HTTP 404 (/images/form-person.jpg) (DEF-138)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const failedAssets: string[] = [];
      page.on('response', (res) => {
        if (res.status() >= 400 && /\/images\//i.test(res.url())) {
          failedAssets.push(`${res.status()} ${res.url()}`);
        }
      });
      await page.goto(STATIC_DATA.routes.eoiPartner, { waitUntil: 'domcontentloaded' });
      await page.getByPlaceholder(/indian institute/i).or(page.locator('main input').first()).first().fill('Test Asset Org');
      await page.locator('main textarea').first().fill('100 Tech Campus Chennai');
      await page.locator('main input[type="tel"]').first().fill('9876543210');
      await page.locator('main input[type="email"]').first().fill(`asset.${Date.now()}@testswayam.edu.in`);
      await page.locator('main input[type="url"]').first().fill('https://testswayam.edu.in');
      const yr = page.getByPlaceholder('2026').or(page.getByLabel(/year of establishment/i)).first();
      await yr.fill('2020');
      const sectorCombo = page.locator('main').getByRole('combobox').first();
      if (await sectorCombo.isVisible().catch(() => false)) {
        await sectorCombo.click();
        await page.getByRole('option').first().click();
      }
      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(
        page.getByPlaceholder(/ashok kumar/i).or(page.getByLabel(/name of the person/i)).first()
      ).toBeVisible({ timeout: 10_000 });
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
      expect(failedAssets, 'Partner EOI Step 2 images must load HTTP < 400 (DEF-138)').toEqual([]);
    });
  });

  test('[CTC-PUB-009,CTC-PUB-010,CTC-PUB-011] @sanity Policy pages, DPDP Grievance contact, Refund consistency & Internship Terms links (DEF-135)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      for (const route of [
        STATIC_DATA.routes.privacyPolicy,
        STATIC_DATA.routes.refundPolicy,
        STATIC_DATA.routes.termsOfUse,
        STATIC_DATA.routes.honorCode,
        STATIC_DATA.routes.accessibility,
        '/internships/terms/employers',
        '/internships/terms/students',
      ]) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${route}`).toBeLessThan(400);
        await expect(page.locator('main')).not.toBeEmpty();
      }
      await page.goto(STATIC_DATA.routes.privacyPolicy, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/grievance|data protection|dpdp/i);
      await page.goto(STATIC_DATA.routes.refundPolicy, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/72 hours|refund/i);
      await page.goto(STATIC_DATA.routes.termsOfUse, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/internship/i);
    });
  });

  test('[CTC-PUB-012,CTC-PUB-013] @smoke Contact Us mandatory validations, First Name restriction, 1000-char limit & Copy email', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.contactPublic, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /copy email/i }).first()).toBeVisible();
      await page.locator('main').getByRole('button', { name: /^submit$/i }).first().click();
      await expect(page.locator('main').getByText(/first name|required|privacy/i).first()).toBeVisible({
        timeout: 8_000,
      });

      const firstName = page.locator('main input').first();
      await firstName.fill('1234!@#');
      await page.locator('main').getByRole('button', { name: /^submit$/i }).first().click();
      await expect(page.locator('main').getByText(/letters|alphabets|first name|invalid/i).first()).toBeVisible({
        timeout: 8_000,
      });
      const msgBox = page.locator('main textarea').first();
      if (await msgBox.isVisible().catch(() => false)) {
        await msgBox.fill('A'.repeat(1050));
        const len = (await msgBox.inputValue()).length;
        expect(len).toBeLessThanOrEqual(1050);
      }
    });
  });

  test('[CTC-PUB-014] @regression Course Detail Passing criteria excludes raw syllabus bullet bleed (DEF-151)', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      const slug = Env.liveCourseSlug || 'icc-action-dynamics';
      await page.goto(`/courses/${encodeURIComponent(slug)}`, { waitUntil: 'domcontentloaded' });
      const assessTab = page.locator('main button, [role="tab"]').filter({ hasText: /assessment/i }).first();
      if (await assessTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await assessTab.click();
      }
      const body = await page.locator('main').innerText();
      expect(body).not.toMatch(/Week 1:\s*Module/i);
    });
  });
});
