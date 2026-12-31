import { test, expect } from '@fixtures/prodReadOnly.fixture';
import type { CourseCardMetadata, CourseDetailMetadata } from '@models/types';
import { STATIC_DATA } from '@data/staticData';
import { DomainAssertions } from '@utils/DomainAssertions';

/**
 * Production / Post-Deployment Read-Only Verification Suite (Balaji Comment #9).
 * Uses `prodReadOnly.fixture.ts` which hard-aborts and fails any POST/PUT/PATCH/DELETE write request.
 */
test.describe('Production Read-Only Verification Profile (@prod @readonly)', () => {
  test('[CTC-PUB-001,CTC-PUB-009,CTC-CAT-001] @prod @readonly Public discovery, legal policies & seeded course parity with zero writes', async ({
    readOnlyPage,
  }) => {
    const consoleErrors: string[] = [];
    readOnlyPage.on('pageerror', (err) => consoleErrors.push(err.message));

    for (const route of [
      STATIC_DATA.routes.home,
      STATIC_DATA.routes.catalog,
      STATIC_DATA.routes.internships,
      STATIC_DATA.routes.partnersPublic,
      STATIC_DATA.routes.about,
      STATIC_DATA.routes.privacyPolicy,
      STATIC_DATA.routes.refundPolicy,
    ]) {
      const res = await readOnlyPage.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `Read-only GET ${route}`).toBeLessThan(400);
      await expect(readOnlyPage.locator('main')).toBeVisible({ timeout: 15_000 });
    }

    // Verify seeded credit-eligible reference course loads and passes window order policy
    const refSlug = STATIC_DATA.seeded.creditEligibleCourse.slug!;
    const detailRes = await readOnlyPage.goto(`/courses/${encodeURIComponent(refSlug)}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(detailRes?.status()).toBeLessThan(400);
    await expect(readOnlyPage.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
    const detailText = await readOnlyPage.locator('main').innerText();
    const detailWindow = DomainAssertions.parseEnrollmentWindow(detailText);
    DomainAssertions.assertEnrollmentWindowOrder(detailWindow, refSlug);

    // Check card-vs-detail metadata parity on first visible free catalog card
    await readOnlyPage.goto(`${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(STATIC_DATA.seeded.freeCourse.title ?? '')}`, {
      waitUntil: 'domcontentloaded',
    });
    await readOnlyPage.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const cardLink = readOnlyPage.locator('main a[href*="/courses/"]').first();
    if (await cardLink.isVisible().catch(() => false)) {
      const cardRaw = await cardLink.innerText();
      const cardHref = (await cardLink.getAttribute('href')) ?? '';
      const cardSlug = cardHref.split('/').filter(Boolean).pop() ?? '';
      const cardHeading = (await cardLink.locator('h2, h3').first().innerText().catch(() => '')).trim();
      const cardAmounts = DomainAssertions.parseInrAmounts(cardRaw);
      const cardModel: CourseCardMetadata = {
        title: cardHeading || STATIC_DATA.seeded.freeCourse.title || cardSlug,
        slug: cardSlug,
        priceKind: /\bfree\b/i.test(cardRaw) ? 'FREE' : 'PAID',
        displayPriceInr: cardAmounts[0] ?? null,
        creditEligible: /credit eligible/i.test(cardRaw),
        rawText: cardRaw,
      };
      await cardLink.click();
      await expect(readOnlyPage).toHaveURL(/\/courses\//);
      await expect(readOnlyPage.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
      const dText = await readOnlyPage.locator('main').innerText();
      const dTitleRaw = (await readOnlyPage.locator('main h1').first().innerText()).trim();
      const dTitle = dTitleRaw.replace(/^free\s+/i, '').trim();
      const detailModel: CourseDetailMetadata = {
        title: dTitle,
        slug: cardSlug,
        priceKind: /\bfree\b/i.test(dText) && !/\+\s*18%\s*gst/i.test(dText) ? 'FREE' : 'PAID',
        creditEligible: /credit eligible/i.test(dText),
        enrollmentWindow: DomainAssertions.parseEnrollmentWindow(dText),
        primaryCtaLabel: '',
        rawText: dText,
      };
      DomainAssertions.assertCourseCardMatchesDetail(cardModel, detailModel);
    }

    expect(consoleErrors, 'Uncaught JS page errors during read-only prod check').toEqual([]);
  });

  test('[CTC-CAT-005,CTC-CAT-006,CTC-NFR-002] @prod @readonly Seeded Paid course detail shows consistent INR amount and non-overlapping header search', async ({
    readOnlyPage,
  }) => {
    const paidSlug = STATIC_DATA.seeded.paidStandardCourse.slug!;
    const res = await readOnlyPage.goto(`/courses/${encodeURIComponent(paidSlug)}`, {
      waitUntil: 'domcontentloaded',
    });
    if ((res?.status() ?? 404) < 400) {
      await expect(readOnlyPage.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
      const text = await readOnlyPage.locator('main').innerText();
      expect(text).toMatch(/₹\s*[\d,]+/);
      expect(text).not.toMatch(/\bNaN\b|\bundefined\b/);
    }

    await readOnlyPage.setViewportSize({ width: 1280, height: 720 });
    await readOnlyPage.goto(STATIC_DATA.routes.home, { waitUntil: 'domcontentloaded' });
    const search = readOnlyPage.locator('header input[type="search"], header input[placeholder*="Search" i]').first();
    if (await search.isVisible().catch(() => false)) {
      const box = await search.boundingBox();
      expect((box?.width ?? 0) > 40).toBe(true);
    }
  });
});
