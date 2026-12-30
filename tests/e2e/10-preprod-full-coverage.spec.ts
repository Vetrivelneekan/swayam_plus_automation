import fs from 'fs';
import path from 'path';
import { test, expect, type Browser, type BrowserContext } from '@playwright/test';

const AUTH_DIR = path.resolve(process.cwd(), 'playwright/.auth');
const authFile = (role: string) => path.join(AUTH_DIR, `${role}.json`);

async function withRoleContext(browser: Browser, role: string, fn: (ctx: BrowserContext) => Promise<void>) {
  const fp = authFile(role);
  test.skip(!fs.existsSync(fp), `Missing storage state for ${role}: ${fp}`);
  const ctx = await browser.newContext({
    storageState: fp,
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  try {
    await fn(ctx);
  } finally {
    await ctx.close();
  }
}

test.describe('@full @preprod SWAYAM Plus Preprod Gap, Negative & Extended Portal Coverage', () => {
  test('@smoke @sanity [TC-N-001, TC-N-005, TC-N-006, TC-INTRN-271, TC-CONT-011, TC-PRE-030..033] Public portals, a11y, 404, Contact negative & legal links', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      // Accessibility & structural integrity across core public routes
      for (const route of ['/', '/catalog', '/internships', '/partners', '/hei', '/contact']) {
        const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(resp?.status(), `HTTP 200 expected for ${route}`).toBe(200);
        const a11y = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          h1Count: document.querySelectorAll('h1').length,
          mainCount: document.querySelectorAll('main').length,
          skipCount: Array.from(document.querySelectorAll('a')).filter(a => a.getAttribute('href') === '#main-content' || /skip/i.test(a.innerText)).length,
          imgsMissingAlt: Array.from(document.querySelectorAll('img')).filter(img => !img.hasAttribute('alt')).length,
        }));
        expect(a11y.lang, `html[lang] missing on ${route}`).toBe('en');
        expect(a11y.h1Count, `single <h1> expected on ${route}`).toBe(1);
        expect(a11y.mainCount, `<main> expected on ${route}`).toBeGreaterThanOrEqual(1);
        expect(a11y.skipCount, `skip link expected on ${route}`).toBeGreaterThanOrEqual(1);
        expect(a11y.imgsMissingAlt, `missing alt attributes on ${route}`).toBe(0);
      }

      // Public Collections, FAQ, Partner EOI (/eoi vs /eoi/partner 404) & Legal Links
      await page.goto('/collections/ugc-validated-courses', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/UGC Validated Courses/i);

      await page.goto('/faq', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1')).toContainText(/Partner questions/i);

      const eoiResp = await page.goto('/eoi', { waitUntil: 'domcontentloaded' });
      expect(eoiResp?.status()).toBe(200);
      await expect(page.locator('main')).toContainText(/Become a SWAYAM Plus Partner/i);

      const staleEoiResp = await page.goto('/eoi/partner', { waitUntil: 'domcontentloaded' });
      expect(staleEoiResp?.status()).toBe(404);

      const r404 = await page.goto('/nonexistent-route-audit-check', { waitUntil: 'domcontentloaded' });
      expect(r404?.status()).toBe(404);
      const body404 = await page.locator('body').innerText();
      expect(body404).not.toMatch(/TypeError|ReferenceError|node_modules|ENOENT/i);

      const r271 = await page.goto('/internships/00000000-0000-0000-0000-000000000000', { waitUntil: 'domcontentloaded' });
      expect(r271?.status()).toBe(404);

      // Footer legal links + /contact negative email & privacy check (TC-H-012, TC-CONT-011, TC-PRE-033)
      await page.goto('/contact', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/pmu-sp@swayam2\.ac\.in/i);
      for (const legal of ['/privacy-policy', '/honor-code', '/terms-of-use', '/refund-policy', '/accessibility']) {
        expect(await page.locator(`footer a[href="${legal}"]`).count(), `Missing footer link ${legal}`).toBeGreaterThan(0);
      }
      await page.locator('main input').nth(0).fill('QA Test');
      await page.locator('main input[type="email"]').first().fill('test@test');
      await page.locator('main input').nth(2).fill('9876543210');
      await page.locator('main button:has-text("Submit")').first().click();
      await expect(page.locator('main')).toContainText(/Enter a valid email address/i);
    } finally {
      await ctx.close();
    }
  });

  test('@smoke @sanity @partner [TC-PRE-001..003, TC-PRE-005, TC-PRE-007..010] Partner Picklists (Pos+Neg), Enrollments, Registration Policy, Proposals Quota & Integration', async ({ browser }) => {
    await withRoleContext(browser, 'partner', async (ctx) => {
      const page = await ctx.newPage();

      // Picklists positive + malformed JSON & empty schema negative checks
      await page.goto('/partner/picklists', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Shared lists you can use/i);
      await expect(page.locator('main')).toContainText(/cag-offices/i);
      await expect(page.locator('main')).toContainText(/dexit-states/i);

      const sampleRes = await page.request.get('/samples/picklist-sample-parent.json');
      expect(sampleRes.status()).toBe(200);

      const fileIn = page.locator('input[type="file"]').first();
      await fileIn.setInputFiles({
        name: 'empty-schema.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ options: [] })),
      });
      await expect(page.locator('main')).toContainText(/Give the list a name of 1 to 80 characters/i);
      await expect(page.locator('main')).toContainText(/A list needs 1 to 5000 options/i);

      // Enrollments filter & CSV export
      await page.goto('/partner/enrollments', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

      // Proposals quota & Change Cycle window dates
      await page.goto('/partner/proposals', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/used this cycle/i);

      await page.goto('/partner/course-changes', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Changes are open|Change requests/i);

      // Integration page
      await page.goto('/partner/integration', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).not.toContainText(/Page not found/i);

      // Course registration approvals + Nodal agency assignment controls
      await page.goto('/partner/courses/test-devops-and-ci-practice-290533?tab=registration', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Every registration proceeds automatically/i);
      await expect(page.locator('main')).toContainText(/Review every registration/i);
      await expect(page.locator('main')).toContainText(/Review matching answers/i);
      await expect(page.getByRole('button', { name: /Save policy/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Assign agency/i })).toBeVisible();

      // Negative verify /partner/organisation stays 404 (DEF-043 / TC-P-072 tracking)
      const orgResp = await page.goto('/partner/organisation', { waitUntil: 'domcontentloaded' });
      expect(orgResp?.status()).toBe(404);
    });
  });

  test('@sanity @employer [TC-PRE-016..019, TC-INTRN-042, TC-INTRN-160, TC-TLNTSCH-045] Employer Org Negative URL, Dates, Card-Detail Date Parity & Talent Search Unsubscribed', async ({ browser }) => {
    await withRoleContext(browser, 'employer', async (ctx) => {
      const page = await ctx.newPage();

      // Employer Organisation negative invalid URL
      await page.goto('/employer/organisation', { waitUntil: 'domcontentloaded' });
      const websiteInput = page.getByLabel(/website/i).first();
      const origVal = await websiteInput.inputValue();
      await websiteInput.fill('http://not-https.example');
      await page.getByRole('button', { name: /save/i }).first().click();
      await expect(page.locator('main')).toContainText(/valid URL/i);
      await websiteInput.fill(origVal || 'https://pwemployerdemo.com');

      // Listing chronological date constraint (TC-INTRN-042)
      await page.goto('/employer/listings/new', { waitUntil: 'domcontentloaded' });
      await page.locator('input[name="closingDate"]').fill('2027-06-30');
      expect(await page.locator('input[name="startDate"]').getAttribute('min')).toBe('2027-06-30');

      // Talent Search Unsubscribed badge check (TC-TLNTSCH-045)
      await page.goto('/employer/talent-search?states=Tamil+Nadu', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Talent Search/i);
      await expect(page.locator('main')).toContainText(/Unsubscribed/i);

      // Summary card vs Detail page closing date consistency on /internships (TC-INTRN-160)
      await page.goto('/internships', { waitUntil: 'domcontentloaded' });
      const firstCardHref = await page.locator('main a[href*="/internships/"]').first().getAttribute('href');
      expect(firstCardHref).toBeTruthy();
      const firstCardText = await page.locator('main a[href*="/internships/"]').first().locator('..').innerText();
      const cardDate = firstCardText.match(/([0-9]{1,2}\s+[A-Za-z]+\s+202[6-9])/)?.[1];
      if (cardDate && firstCardHref) {
        await page.goto(firstCardHref, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(cardDate);
      }
    });
  });

  test('@smoke @sanity @learner [TC-INTRN-270, TC-PRE-038] Learner Internship Experience Future Date Guard & Sharing Toggles', async ({ browser }) => {
    await withRoleContext(browser, 'learner', async (ctx) => {
      const page = await ctx.newPage();
      await page.goto('/dashboard/internships', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Sharing with employers/i);
      await expect(page.getByRole('button', { name: /Withdraw consent/i })).toBeVisible();
      await expect(page.locator('label').filter({ hasText: /Let employers find me/i }).locator('button[role="checkbox"]')).toBeVisible();
      await expect(page.locator('label').filter({ hasText: /Email me when an employer shows interest/i }).locator('button[role="checkbox"]')).toBeVisible();

      // Verify future From month cannot be saved (DEF-098 / TC-INTRN-270)
      await page.getByRole('button', { name: 'Edit experience' }).click();
      const dlg = page.getByRole('dialog').first();
      await dlg.getByRole('button', { name: /add role/i }).click();
      const maxMonth = await dlg.locator('input[name="fromMonth"]').getAttribute('max');
      expect(maxMonth).toMatch(/^20\d{2}-\d{2}$/);
      await dlg.locator('input[name="organisation"]').fill('QA Negative Date Check');
      await dlg.locator('input[name="title"]').fill('Tester');
      await dlg.locator('input[name="fromMonth"]').fill('2028-06');
      await dlg.getByRole('button', { name: /save role/i }).click();
      await expect(dlg).toContainText(/No experience yet/i);
    });
  });

  test('@smoke @sanity @admin [TC-PRE-004, TC-PRE-020..029, TC-PRE-036..037, TC-P-061, TC-CP-015] Admin Extended Consoles, Audit Logs, Date CSV Guard & Governance', async ({ browser }) => {
    await withRoleContext(browser, 'admin', async (ctx) => {
      const page = await ctx.newPage();

      await page.goto('/admin/partners', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Partner management/i);

      await page.goto('/admin/credentials', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Credentials/i);

      await page.goto('/admin/campaigns/ugc-validated-courses', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/UGC Validated Courses/i);

      await page.goto('/admin/picklists', { waitUntil: 'domcontentloaded' });
      await page.locator('input[type="file"]').first().setInputFiles({
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{ invalid json'),
      });
      await expect(page.locator('main')).toContainText(/JSON|invalid|format|error/i);

      await page.goto('/admin/courses/new', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Audience & schedule/i);

      await page.goto('/admin/payments?state=stuck', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Find a payment/i);

      await page.goto('/admin/refunds', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Within 72 hours, under 20%/i);

      await page.goto('/admin/partner-applications/proposals', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/To screen/i);

      await page.goto('/admin/users/nodal-admins', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Nodal admins/i);

      await page.goto('/admin/internships?tab=joining', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Corporate Mitra/i);

      // Expand Learner row for Reset 2FA / Block enrollments / Erase account & Events audit log
      await page.goto('/admin/users/learners?q=test.learner.290649%40testswayam.in', { waitUntil: 'domcontentloaded' });
      const expBtn = page.locator('main table tbody button[aria-expanded="false"]').first();
      if (await expBtn.isVisible().catch(() => false)) await expBtn.click();
      await expect(page.locator('main')).toContainText(/Erase account/i);
      await expect(page.locator('main')).toContainText(/Reset 2FA/i);
      await expect(page.locator('main')).toContainText(/Consent granted|User registered/i);

      // T20 Assessment zero-row date filter disables Registrations (CSV) cleanly
      await page.goto('/admin/courses/t20-matchup-training/assessment', { waitUntil: 'domcontentloaded' });
      const dIns = page.locator('main input[type="date"]');
      await dIns.nth(0).fill('2026-12-28');
      await dIns.nth(1).fill('2026-12-28');
      await expect(page.getByRole('button', { name: /Registrations \(CSV\)/i })).toBeDisabled();
    });
  });

  test('@smoke @sanity @rbac @nodal [TC-PRE-011..014, TC-PRE-034..035, TC-P-068] Cross-Role RBAC Isolation, Nodal /agency Portal & Unauth API Guard', async ({ browser }) => {
    // 1. Unauthenticated API guard
    const guestCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      for (const route of ['/admin', '/partner', '/employer', '/pic', '/agency', '/dashboard']) {
        const p = await guestCtx.newPage();
        await p.goto(route, { waitUntil: 'domcontentloaded' });
        expect(p.url(), `Guest ${route} must redirect to login`).toMatch(/\/login/i);
        await p.close();
      }
      const unauthApi = await guestCtx.request.post('/api/partner/picklists', { data: { code: 'x' } });
      expect([401, 403, 404, 405]).toContain(unauthApi.status());
    } finally {
      await guestCtx.close();
    }

    // 2. Role cross-portal isolation checks (Learner, Partner, Employer, PIC, Nodal)
    const matrix: Array<[string, string[], string]> = [
      ['learner', ['/admin', '/partner', '/employer', '/pic', '/agency'], '/dashboard'],
      ['partner', ['/admin', '/employer', '/pic', '/agency'], '/partner'],
      ['employer', ['/admin', '/partner', '/pic', '/agency'], '/employer'],
      ['pic', ['/admin', '/partner', '/employer', '/agency'], '/pic'],
    ];
    for (const [role, forbidden, home] of matrix) {
      await withRoleContext(browser, role, async (ctx) => {
        const page = await ctx.newPage();
        for (const bad of forbidden) {
          await page.goto(bad, { waitUntil: 'domcontentloaded' });
          expect(page.url().startsWith(new URL(home, page.url()).href), `${role} accessing ${bad} stayed on ${page.url()}`).toBeTruthy();
        }
      });
    }

    // 3. Nodal Agency portal routes (/agency, /agency/requests, /agency/reviews) + RBAC
    if (fs.existsSync(authFile('nodal'))) {
      await withRoleContext(browser, 'nodal', async (ctx) => {
        const page = await ctx.newPage();
        await page.goto('/agency', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/Exemption courses/i);
        await page.goto('/agency/requests', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/Exemption requests/i);
        await page.goto('/agency/reviews', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/Enrollment reviews/i);
        for (const bad of ['/admin', '/partner', '/employer', '/pic']) {
          await page.goto(bad, { waitUntil: 'domcontentloaded' });
          expect(page.url()).toContain('/agency');
        }
      });
    }
  });
});
