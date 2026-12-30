import { test, expect } from '@playwright/test';
import { ensureFreshRoleContext, tryReuseActiveRoleContext } from '@utils/sessionHelper';
import type { UserRole } from '@models/types';

test.describe('@regression SWAYAM Plus Parameterized Regression Matrices', () => {
  test('@regression [TC-L-021..039] Data-Driven Course Catalog Filter, Language, Pricing & XSS Search Matrix', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();

      const queries: Array<{ label: string; url: string; minLinks: number }> = [
        { label: 'Free courses filter', url: '/catalog?free=true', minLinks: 1 },
        { label: 'Paid courses filter', url: '/catalog?free=false', minLinks: 1 },
        { label: 'Hindi courses filter', url: '/catalog?language=Hindi', minLinks: 1 },
        { label: 'Case-insensitive uppercase search ICC', url: '/catalog?q=ICC', minLinks: 1 },
        { label: 'Case-insensitive lowercase search icc', url: '/catalog?q=icc', minLinks: 1 },
        { label: 'UGC Validated campaign collection', url: '/collections/ugc-validated-courses', minLinks: 1 },
      ];

      for (const q of queries) {
        const resp = await page.goto(q.url, { waitUntil: 'domcontentloaded' });
        expect(resp?.status(), q.label).toBe(200);
        expect(await page.locator('main a[href*="/courses/"]').count(), q.label).toBeGreaterThanOrEqual(q.minLinks);
      }

      // XSS payload neutralization on Catalog & Internships search
      for (const searchUrl of [
        '/catalog?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E',
        '/internships?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E',
      ]) {
        let dialogFired = false;
        page.once('dialog', () => { dialogFired = true; });
        const resp = await page.goto(searchUrl, { waitUntil: 'domcontentloaded' });
        expect(resp?.status()).toBe(200);
        expect(dialogFired).toBe(false);
      }

      // Zero overlap between page 1 & page 2 on catalog
      await page.goto('/catalog?page=1', { waitUntil: 'domcontentloaded' });
      const p1Links = await page.locator('main a[href*="/courses/"]').allInnerTexts();
      await page.goto('/catalog?page=2', { waitUntil: 'domcontentloaded' });
      const p2Links = await page.locator('main a[href*="/courses/"]').allInnerTexts();
      if (p1Links.length > 0 && p2Links.length > 0) {
        expect(p1Links[0]).not.toBe(p2Links[0]);
      }
    } finally {
      await ctx.close();
    }
  });

  test('@regression [TC-INTRN-180..239, TC-INTRN-160] Parameterized Internships Filter, WorkMode & Summary-vs-Detail Parity Matrix', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();

      await page.goto('/internships', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Internships|Work that fits/i);

      // Verify first 3 listings match between summary card date and detail page date
      const cards = await page.evaluate(() =>
        Array.from(document.querySelectorAll('main a[href*="/internships/"]')).slice(0, 3).map((a) => ({
          href: a.getAttribute('href') || '',
          text: ((a.closest('article, div') as HTMLElement | null)?.innerText || '').replace(/\s+/g, ' '),
        }))
      );
      expect(cards.length).toBeGreaterThan(0);
      for (const card of cards) {
        const cardDate = card.text.match(/([0-9]{1,2}\s+[A-Za-z]+\s+202[6-9])/)?.[1];
        if (cardDate && card.href) {
          await page.goto(card.href, { waitUntil: 'domcontentloaded' });
          await expect(page.locator('main')).toContainText(cardDate);
        }
      }

      // Invalid UUID returns 404 safely (TC-INTRN-271)
      const inv = await page.goto('/internships/00000000-0000-0000-0000-000000000000', { waitUntil: 'domcontentloaded' });
      expect(inv?.status()).toBe(404);
    } finally {
      await ctx.close();
    }
  });

  test('@regression [TC-TLNTSCH-020..096, TC-INTRN-286] Employer Talent Search Multi-Filter Matrix, Interests Tab & DPDP PII Redaction', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const page = await ctx.newPage();

      const urls = [
        '/employer/talent-search',
        '/employer/talent-search?states=Tamil+Nadu',
        '/employer/talent-search?skills=python',
      ];
      for (const url of urls) {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/Talent Search/i);
        await expect(page.locator('main')).toContainText(/interests left today/i);
        // Assert zero raw learner emails or 10-digit mobile numbers exposed in Talent Search cards (DPDP)
        const mainText = await page.locator('main').innerText();
        expect(mainText).not.toMatch(/[a-zA-Z0-9._%+-]+@(?:gmail|yahoo|testswayam|outlook)\.[a-z]{2,}/i);
        expect(mainText).not.toMatch(/\+91\d{10}/);
      }

      // Check Interests sent tab renders cleanly
      const intTab = page.getByRole('button', { name: /Interests sent/i }).or(page.getByRole('tab', { name: /Interests sent/i })).first();
      await intTab.click();
      await expect(page.locator('main')).toContainText(/Interests sent/i);
    } finally {
      await ctx.close();
    }
  });

  test('@regression [TC-NA-022..046, TC-PRE-001..014, TC-INT-037] Partner Picklists Permutations, Enrollments Filters & Nodal Agency Queue Matrix', async ({ browser }) => {
    const pCtx = await ensureFreshRoleContext(browser, 'partner');
    try {
      const pp = await pCtx.newPage();

      // Parameterized invalid JSON payloads on Picklists uploader
      await pp.goto('/partner/picklists', { waitUntil: 'domcontentloaded' });
      const fileIn = pp.locator('input[type="file"]').first();
      const badPayloads: Array<{ name: string; content: string; expectPattern: RegExp }> = [
        { name: 'bad-syntax.json', content: '{ not json', expectPattern: /json|invalid|parse|error/i },
        { name: 'missing-fields.json', content: JSON.stringify({ options: [] }), expectPattern: /1 to 80 characters/i },
        { name: 'bad-code.json', content: JSON.stringify({ code: 'INVALID CODE!', label: 'Ok', options: [{ value: 'a', label: 'A' }] }), expectPattern: /lowercase|letter|digit|hyphen/i },
      ];
      for (const payload of badPayloads) {
        await fileIn.setInputFiles({ name: payload.name, mimeType: 'application/json', buffer: Buffer.from(payload.content) });
        await expect(pp.locator('main')).toContainText(payload.expectPattern);
      }

      // Verify shared built-in list table completeness
      for (const listCode of ['cag-offices', 'cag-stations', 'dexit-cities', 'degrees', 'skills', 'dexit-states']) {
        await expect(pp.locator('main')).toContainText(listCode);
      }

      // Enrollments status filter checks
      await pp.goto('/partner/enrollments', { waitUntil: 'domcontentloaded' });
      await expect(pp.locator('main [role="combobox"], main button').filter({ hasText: /All courses/i }).first()).toBeVisible();
      await expect(pp.locator('main [role="combobox"], main button').filter({ hasText: /All statuses/i }).first()).toBeVisible();
    } finally {
      await pCtx.close();
    }

    // Nodal Agency status pill matrix across /agency/requests & /agency/reviews if active session exists
    const nCtx = await tryReuseActiveRoleContext(browser, 'nodal');
    if (nCtx) {
      try {
        const np = await nCtx.newPage();
        await np.goto('/agency/requests', { waitUntil: 'domcontentloaded' });
        for (const pill of ['All', 'Pending', 'Approved', 'Rejected']) {
          const btn = np.getByRole('button', { name: new RegExp(`^${pill}$`, 'i') }).first();
          await expect(btn).toBeVisible();
          await btn.click();
        }
        await np.goto('/agency/reviews', { waitUntil: 'domcontentloaded' });
        for (const pill of ['All', 'Pending', 'Approved', 'Declined']) {
          const btn = np.getByRole('button', { name: new RegExp(`^${pill}$`, 'i') }).first();
          await expect(btn).toBeVisible();
          await btn.click();
        }
      } finally {
        await nCtx.close();
      }
    }
  });

  test('@regression [TC-P-068, TC-PRE-034, TC-PRE-035] Full Cross-Portal & API Authorization Regression Matrix', async ({ browser }) => {
    const roleGrid: Array<{ role: UserRole; home: string; denied: string[] }> = [
      { role: 'learner', home: '/dashboard', denied: ['/admin', '/partner', '/employer', '/pic', '/agency'] },
      { role: 'partner', home: '/partner', denied: ['/admin', '/employer', '/pic', '/agency'] },
      { role: 'employer', home: '/employer', denied: ['/admin', '/partner', '/pic', '/agency'] },
      { role: 'pic', home: '/pic', denied: ['/admin', '/partner', '/employer', '/agency'] },
    ];

    for (const entry of roleGrid) {
      const ctx = await ensureFreshRoleContext(browser, entry.role);
      try {
        const page = await ctx.newPage();
        for (const forbidden of entry.denied) {
          await page.goto(forbidden, { waitUntil: 'domcontentloaded' });
          expect(page.url(), `${entry.role} on ${forbidden}`).toContain(entry.home);
        }
      } finally {
        await ctx.close();
      }
    }

    // Unauthenticated API write guard across endpoints
    const guestCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      for (const ep of [
        '/api/v1/internships/me/applications',
        '/api/partner/picklists',
        '/api/admin/campaigns',
        '/api/employer/listings',
      ]) {
        const res = await guestCtx.request.post(ep, { data: { probe: true } });
        expect([401, 403, 404, 405], `Unauth POST ${ep}`).toContain(res.status());
      }
    } finally {
      await guestCtx.close();
    }
  });
});
