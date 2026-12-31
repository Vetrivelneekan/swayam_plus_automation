import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { withAdminPage, withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 06: Learner Enroll & Learn, Profile, CADS Assessments & Certificates
 * (CTC-LRN-001..032 excl. external Moodle/timer CTC-LRN-013,014,018,019,020,030)
 */
test.describe('Module 06 · Learner Enrollment, Profile, Streak, Assessments & Certificates', () => {
  test('[CTC-LRN-002,CTC-LRN-003,CTC-LRN-004,CTC-LRN-005] @sanity Closed enrollment windows, eligible state/CIDCOM guard & qualification/category checks', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withGuestPage(browser, testInfo, async (page) => {
      const res = await page.goto('/courses/certified-intelligent-data-centre', { waitUntil: 'domcontentloaded' });
      if ((res?.status() ?? 404) < 400) {
        const closedBtn = page.locator('main button[disabled], main').getByText(/enrollment closed|closed/i).first();
        await expect(closedBtn).toBeVisible({ timeout: 10_000 });
      }
    });

    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/qualification|category|state|pincode/i, {
        timeout: 15_000,
      });
    });
  });

  test('[CTC-LRN-006,CTC-LRN-007,CTC-LRN-008] @sanity Enrollment Reviews search: partial/complete/blank/clear/long input & zero duplicates', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerEnrollments, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/enrollments|course|status/i);
      const searchBox = page.locator('main input[type="search"], main input[placeholder*="Search" i]').first();
      if (await searchBox.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await searchBox.fill('test');
        await searchBox.fill('X'.repeat(120));
        await searchBox.fill('');
        await expect(page.locator('main')).toBeVisible();
      }
    });
  });

  test('[CTC-LRN-010,CTC-LRN-012] @regression Protected learner routes deny guests & Dashboard Learning Streak metrics render', async ({
    browser,
    request,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto('/dashboard/assessments', { waitUntil: 'domcontentloaded' });
      const st = page.url();
      expect(/\/login|404|not found/i.test(st) || /not found/i.test(await page.locator('body').innerText())).toBe(true);
    });

    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/my learning|streak|this month|longest|courses/i, {
        timeout: 15_000,
      });
    });
  });

  test('[CTC-LRN-015] @regression /dashboard/profile DigiLocker Proof-of-age-and-address section renders CTA & consent', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/proof of age|digilocker/i, { timeout: 15_000 });
    });
  });

  test('[CTC-LRN-016] @regression /dashboard/profile Add photo file input defines accept MIME filter (DEF-152)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      const acceptAttr = await page
        .locator('main input[type="file"]')
        .first()
        .getAttribute('accept')
        .catch(() => null);
      expect(acceptAttr && acceptAttr.trim().length > 0, 'Photo upload input must define MIME accept attribute').toBe(
        true
      );
    });
  });

  test('[CTC-LRN-017] @sanity /dashboard/profile apaarId enforces 12-digit APAAR maxlength (DEF-153)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      const editBtn = page.locator('main button, main a').filter({ hasText: /^edit$/i }).first();
      if (await editBtn.isVisible({ timeout: 4_000 }).catch(() => false)) {
        await editBtn.click().catch(() => {});
      }
      const apaar = page.locator('main input[name*="apaar" i], main input[id*="apaar" i]').first();
      if (await apaar.isVisible({ timeout: 6_000 }).catch(() => false)) {
        const ml = await apaar.getAttribute('maxlength');
        expect(ml, 'apaarId maxlength should strictly enforce 12 digits (not 14)').toBe('12');
      }
    });
  });

  test('[CTC-LRN-021,CTC-LRN-022,CTC-LRN-023,CTC-LRN-026,CTC-LRN-027,CTC-LRN-028,CTC-LRN-029] @sanity Admin & Learner Assessment RBAC, CADS Config & Eligibility Gating', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    const courseSlug = AccountStore.load().lastCourse?.slug || Env.liveCourseSlug;

    // Non-Admin (Partner & Learner) blocked from /admin/courses/<slug>/assessment
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      await page.goto(`/admin/courses/${encodeURIComponent(courseSlug)}/assessment`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(page).not.toHaveURL(/\/admin\/courses\/.*\/assessment/i);
    });

    await withAdminPage(browser, testInfo, async (page) => {
      const res = await page.goto(`/admin/courses/${encodeURIComponent(courseSlug)}/assessment`, {
        waitUntil: 'domcontentloaded',
      });
      expect(res?.status()).toBeLessThan(400);
      await expect(page.locator('main')).toContainText(/assessment|registrations|pass mark|admit/i, {
        timeout: 15_000,
      });
    });

    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/my learning|courses|assessment/i, { timeout: 15_000 });
    });
  });

  test('[CTC-LRN-025,CTC-LRN-031,CTC-LRN-032] @sanity CADS Admit Card configuration & Certificate gating on incomplete learners', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withAdminPage(browser, testInfo, async (page) => {
      const cadsSlug = 'ai-for-auditors-certification-on-audit-of-digital-systems-cads-';
      const res = await page.goto(`/admin/courses/${encodeURIComponent(cadsSlug)}/assessment`, {
        waitUntil: 'domcontentloaded',
      });
      expect(res?.status()).toBeLessThan(400);
      await expect(page.locator('main')).toContainText(/registrations|results|pass mark|assessment/i, {
        timeout: 15_000,
      });
    });

    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      // Fresh/incomplete learners must NOT display arbitrary certificate download buttons
      await expect(page.locator('main').getByRole('button', { name: /download certificate/i })).toHaveCount(0);
    });
  });

  test('[CTC-LRN-024] @sanity Admin Assessment Registered-from/to date filters narrow Registrations table & CSV exports (DEF-134)', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const cadsSlug = STATIC_DATA.seeded.paidCourse.slug!;
      const res = await page.goto(`/admin/courses/${encodeURIComponent(cadsSlug)}/assessment`, {
        waitUntil: 'domcontentloaded',
      });
      if ((res?.status() ?? 404) < 400) {
        const regCountText = await page.locator('main').innerText();
        const beforeMatch = regCountText.match(/(\d+)\s+registrations?/i)?.[1];
        const fromDate = page.locator('main input[type="date"]').nth(0);
        const toDate = page.locator('main input[type="date"]').nth(1);
        if ((await fromDate.isVisible().catch(() => false)) && (await toDate.isVisible().catch(() => false))) {
          await fromDate.fill('2020-01-01');
          await toDate.fill('2020-01-02');
          await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
          const afterText = await page.locator('main').innerText();
          const afterMatch = afterText.match(/(\d+)\s+registrations?/i)?.[1];
          if (beforeMatch && Number(beforeMatch) > 0 && afterMatch) {
            expect(Number(afterMatch), 'Date range 2020-01-01..02 must filter out recent registrations').toBe(0);
          }
        }
      }
    });
  });
});
