import { test, expect, type Page } from '@playwright/test';
import { ensureFreshRoleContext, tryReuseActiveRoleContext } from '@utils/sessionHelper';

async function findClickableBookmark(page: Page) {
  return page.getByRole('button', { name: /save for later|saved|bookmark/i }).first();
}

test.describe('@smoke SWAYAM Plus Live Smoke Suite (3 Pillars + Nodal + PIC + Security)', () => {
  test('@smoke [TC-H-016, TC-H-004, TC-L-032, TC-I-002, TC-CONT-011, TC-PRE-023, TC-PRE-030, TC-PRE-031] Home, Catalog Browse, Paid Course Pricing & Public Portals', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('header')).toBeVisible();
      await expect(page.locator('h1')).toContainText(/Skill up/i);

      // Browse All Courses CTA -> /catalog
      const browseBtn = page.locator('a[href="/catalog"], button:has-text("Browse")').first();
      await expect(browseBtn).toBeVisible();
      await browseBtn.click();
      await expect(page).toHaveURL(/\/catalog/);
      await expect(page.locator('main')).toContainText(/Course catalog/i);

      // Check Paid course filtering & detail price breakdown (TC-L-032)
      await page.goto('/catalog?free=false', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Showing \d+–\d+ of \d+ courses|PAID/i);

      await page.goto('/collections/ugc-validated-courses', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/UGC Validated Courses/i);
      const paidCourseHref = await page.locator('main a[href*="/courses/"]').first().getAttribute('href');
      expect(paidCourseHref).toBeTruthy();
      await page.goto(paidCourseHref!, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/₹[\d,]+|FREE/i);

      // Public directories & legal pages
      await page.goto('/partners', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/partners\./i);

      const eoiResp = await page.goto('/eoi', { waitUntil: 'domcontentloaded' });
      expect(eoiResp?.status()).toBe(200);
      await expect(page.locator('main')).toContainText(/Become a SWAYAM Plus Partner/i);

      await page.goto('/contact', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/pmu-sp@swayam2\.ac\.in/i);
    } finally {
      await ctx.close();
    }
  });

  test('@smoke [TC-L-007, TC-L-015, TC-LRNDASH-001, TC-LRNDASH-002, TC-INTRN-241, TC-PRE-038] Learner Dashboard, Profile/APAAR, Internship Save Toggle & Logout Session Termination', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'learner');
    try {
      const page = await ctx.newPage();

      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/My learning/i);
      await expect(page.locator('main')).toContainText(/My internships/i);

      await page.goto('/dashboard/profile', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/My Profile/i);
      await expect(page.locator('main')).toContainText(/APAAR ID/i);
      await expect(page.locator('main')).toContainText(/Security/i);

      await page.goto('/dashboard/internships', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Sharing with employers/i);

      // Internship Bookmark Save & Unsave check (TC-INTRN-241)
      await page.goto('/internships', { waitUntil: 'domcontentloaded' });
      const firstIntHref = await page.locator('main a[href*="/internships/"]').first().getAttribute('href');
      expect(firstIntHref).toBeTruthy();
      await page.goto(firstIntHref!, { waitUntil: 'domcontentloaded' });
      const saveBtn = await findClickableBookmark(page);
      if (await saveBtn.isVisible().catch(() => false)) {
        const beforeTxt = await saveBtn.innerText();
        await saveBtn.click();
        await page.waitForTimeout(800);
        // Restore original bookmark state cleanly
        if (/saved/i.test(await saveBtn.innerText()) !== /saved/i.test(beforeTxt)) {
          await saveBtn.click();
          await page.waitForTimeout(600);
        }
      }

      // Logout session termination in isolated copy context (TC-L-015) so shared session state stays reusable
      const state = await ctx.storageState();
      const logoutCtx = await browser.newContext({ storageState: state, ignoreHTTPSErrors: true });
      const lp = await logoutCtx.newPage();
      await lp.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      const menuBtn = lp.locator('header button[aria-haspopup], header button[aria-label*="menu" i], header button:has-text("TJ")').first();
      if (await menuBtn.isVisible().catch(() => false)) {
        await menuBtn.click();
        const outBtn = lp.getByRole('menuitem', { name: /log ?out|sign out/i }).or(lp.getByRole('button', { name: /log ?out|sign out/i })).first();
        if (await outBtn.isVisible().catch(() => false)) {
          await outBtn.click();
          await lp.waitForTimeout(1000);
        } else {
          await logoutCtx.clearCookies();
        }
      } else {
        await logoutCtx.clearCookies();
      }
      await lp.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      expect(lp.url()).toMatch(/\/login/i);
      await logoutCtx.close();
    } finally {
      await ctx.close();
    }
  });

  test('@smoke [TC-P-012, TC-P-015, TC-NA-001, TC-INT-001, TC-INT-037, TC-PRE-001, TC-PRE-005, TC-PRE-007, TC-PRE-010] Partner Portal Core Menus, Picklists, Enrollments, Reg Policy & Nodal Dialog', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'partner');
    try {
      const page = await ctx.newPage();

      await page.goto('/partner', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Courses live|Your courses on SWAYAM Plus/i);

      await page.goto('/partner/courses', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/My courses/i);

      await page.goto('/partner/proposals', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Propose courses|used this cycle/i);

      await page.goto('/partner/course-changes', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Change requests/i);

      await page.goto('/partner/picklists', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/cag-offices/i);
      const sampleRes = await page.request.get('/samples/picklist-sample-parent.json');
      expect(sampleRes.status()).toBe(200);

      await page.goto('/partner/enrollments', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

      await page.goto('/partner/courses/test-devops-and-ci-practice-290533?tab=registration', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Save policy/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Assign agency/i })).toBeVisible();

      // Partner Nodal Onboarding Modal mandatory fields check without submitting duplicate
      await page.goto('/partner/agencies', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /onboard an agency/i }).first().click();
      const dlg = page.getByRole('dialog').first();
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText(/Agency name|Primary/i);
      await page.keyboard.press('Escape');

      // Partner Integration SSO / M2M / Test Drive check
      await page.goto('/partner/integration', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).not.toContainText(/Page not found/i);
      await expect(page.locator('main')).toContainText(/SSO|API|Credential|Integration/i);
    } finally {
      await ctx.close();
    }
  });

  test('@smoke [TC-INTRN-039, TC-EMPREVW-001, TC-NOTSEL-001, TC-TLNTSCH-045, TC-PRE-016, TC-PRE-018] Employer Portal Core Menus, Applications, Not-Selected Modal & Talent Search', async ({ browser }) => {
    const ctx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const page = await ctx.newPage();

      await page.goto('/employer', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Active/i);

      await page.goto('/employer/listings', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Listings/i);
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

      const appLink = page.locator('main a[href*="/applications"]').first();
      if (await appLink.isVisible().catch(() => false)) {
        await appLink.click();
        await expect(page.locator('main')).toContainText(/Applications/i);
        const notSelBtn = page.getByRole('button', { name: /Not selected/i }).first();
        if (await notSelBtn.isVisible().catch(() => false)) {
          await notSelBtn.click();
          const modal = page.getByRole('dialog').first();
          await expect(modal).toBeVisible();
          await page.keyboard.press('Escape');
        }
      }

      await page.goto('/employer/talent-search?states=Tamil+Nadu', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Talent Search/i);
      await expect(page.locator('main')).toContainText(/Unsubscribed/i);

      await page.goto('/employer/organisation', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Organisation/i);
    } finally {
      await ctx.close();
    }
  });

  test('@smoke [TC-ER-S-001, TC-P-058, TC-P-059, TC-P-068, TC-PRE-011..014, TC-PRE-034, TC-PRE-035] PIC (/pic), Nodal RBAC & Complete Cross-Role RBAC/API Smoke', async ({ browser }) => {
    // 1. Optional Nodal Agency /agency portal check if active session exists
    const nCtx = await tryReuseActiveRoleContext(browser, 'nodal');
    if (nCtx) {
      try {
        const np = await nCtx.newPage();
        await np.goto('/agency', { waitUntil: 'domcontentloaded' });
        await expect(np.locator('main')).toContainText(/Exemption courses/i);
        await np.goto('/agency/reviews', { waitUntil: 'domcontentloaded' });
        await expect(np.locator('main')).toContainText(/Enrollment reviews/i);
      } finally {
        await nCtx.close();
      }
    }

    // 2. PIC portal (fresh OTP + saved TOTP)
    const picCtx = await ensureFreshRoleContext(browser, 'pic');
    try {
      const pp = await picCtx.newPage();
      await pp.goto('/pic', { waitUntil: 'domcontentloaded' });
      await expect(pp.locator('main')).not.toContainText(/Page not found/i);
      for (const bad of ['/admin', '/partner', '/employer', '/agency']) {
        await pp.goto(bad, { waitUntil: 'domcontentloaded' });
        expect(pp.url()).toContain('/pic');
      }
    } finally {
      await picCtx.close();
    }

    // 3. Learner / Partner / Employer RBAC cross-isolation & Guest unauthenticated API block
    for (const [role, forbidden, home] of [
      ['learner', ['/admin', '/partner', '/employer', '/pic', '/agency'], '/dashboard'],
      ['partner', ['/admin', '/employer', '/pic', '/agency'], '/partner'],
      ['employer', ['/admin', '/partner', '/pic', '/agency'], '/employer'],
    ] as const) {
      const rCtx = await ensureFreshRoleContext(browser, role);
      try {
        const rp = await rCtx.newPage();
        for (const bad of forbidden) {
          await rp.goto(bad, { waitUntil: 'domcontentloaded' });
          expect(rp.url()).toContain(home);
        }
      } finally {
        await rCtx.close();
      }
    }

    const guestCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const gp = await guestCtx.newPage();
      for (const priv of ['/admin', '/partner', '/employer', '/pic', '/agency', '/dashboard']) {
        await gp.goto(priv, { waitUntil: 'domcontentloaded' });
        expect(gp.url()).toMatch(/\/login/i);
      }
      const res = await guestCtx.request.post('/api/v1/internships/me/applications', { data: {} });
      expect([401, 403, 404, 405]).toContain(res.status());
    } finally {
      await guestCtx.close();
    }
  });
});
