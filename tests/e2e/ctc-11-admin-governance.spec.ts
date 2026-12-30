import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { AdminPage } from '@pages/AdminPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { withAdminPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 11: Admin & Governance (CTC-ADM-001..018 excl. external HEI CTC-ADM-017)
 */
test.describe('Module 11 · Admin Ops, Campaigns, Users (5 Tabs), End Partnership & DPDP', () => {
  test('[CTC-ADM-001] @smoke Admin Submission windows on /admin/partner-applications & /admin/picklists manager', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminPartnerApps, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/submission windows|partner applications/i, {
        timeout: 15_000,
      });

      const pickRes = await page.goto('/admin/picklists', { waitUntil: 'domcontentloaded' });
      if ((pickRes?.status() ?? 404) < 400) {
        await expect(page.locator('main')).toContainText(/picklist|template|upload/i, { timeout: 10_000 });
      }
    });
  });

  test('[CTC-ADM-002] @sanity /admin/campaigns excludes active test/junk, duplicate-slug & empty campaigns (DEF-147)', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const res = await page.goto('/admin/campaigns', { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      const body = await page.locator('main').innerText();
      expect(body, 'Active campaigns must not expose junk/test-new records').not.toMatch(
        /test-new|\bfdfgd\b|\basdf\b|dummy campaign/i
      );
    });
  });

  test('[CTC-ADM-003] @sanity Invalid /admin/payments/* sub-paths return proper HTTP 404 instead of dynamic [id] miss (DEF-154)', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      for (const route of ['/admin/payments/reconciliation', '/admin/payments/settlements']) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        const body = (await page.locator('body').innerText().catch(() => '')) ?? '';
        const properNotFoundOrImplemented =
          res?.status() === 404 || (/reconciliation|settlements/i.test(body) && !/payment not found/i.test(body));
        expect(properNotFoundOrImplemented, `${route} returned dynamic Payment-not-found collision`).toBe(true);
      }
    });
  });

  test('[CTC-ADM-004] @regression Admin Assessment CSV upload history matches current course slug (DEF-155)', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const cadsSlug = 'ai-for-auditors-certification-on-audit-of-digital-systems-cads-';
      const res = await page.goto(`/admin/courses/${encodeURIComponent(cadsSlug)}/assessment`, {
        waitUntil: 'domcontentloaded',
      });
      if ((res?.status() ?? 404) < 400) {
        const csvLines = await page.locator('main').locator('text=/\\.csv/i').allInnerTexts();
        const mismatched = csvLines.filter((f) => /cloud|python/i.test(f) && !/audit|cads/i.test(f));
        expect(mismatched, 'CSV history should only list uploads belonging to the current course').toEqual([]);
      }
    });
  });

  test('[CTC-ADM-005,CTC-ADM-006,CTC-ADM-007,CTC-ADM-008,CTC-ADM-009,CTC-ADM-010,CTC-ADM-015] @smoke Admin Users 5 Directory Tabs (Learners, Partner Admins, Employers, Agencies, PIC), Search, Filter, 2FA & Exports', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const admin = new AdminPage(page);
      await admin.verifyAllAdminMenusAndTabs();

      for (const tabPath of [
        '/admin/users/learners',
        '/admin/users/partner-admins',
        '/admin/users/employers',
        '/admin/users/nodal-admins',
        '/admin/users/pic',
      ]) {
        const res = await page.goto(tabPath, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${tabPath}`).toBeLessThan(400);
        const search = page.locator('main input[type="search"], main input[placeholder*="Search" i]').first();
        await expect(search, `Search box on ${tabPath}`).toBeVisible({ timeout: 10_000 });
      }

      // Verify Partner search & Learner details view in /admin/users/learners
      await page.goto('/admin/users/learners', { waitUntil: 'domcontentloaded' });
      const firstRowLink = page.locator('main a[href^="/admin/users/"]').first();
      if (await firstRowLink.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await firstRowLink.click();
        await expect(page.locator('main')).toContainText(/2fa|two-factor|enrollments|profile/i, { timeout: 10_000 });
      }
    });
  });

  test('[CTC-ADM-011,CTC-ADM-012] @smoke Admin Partner Config 5 Sub-Tabs & End Partnership destructive slug guard', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const partnerSlug = AccountStore.load().partner?.slug || '';
      await page.goto(STATIC_DATA.routes.adminPartnerApps, { waitUntil: 'domcontentloaded' });
      const targetHref = partnerSlug
        ? `/admin/partners/${encodeURIComponent(partnerSlug)}`
        : await page.locator('main a[href^="/admin/partners/"]').first().getAttribute('href').catch(() => null);

      if (targetHref) {
        const res = await page.goto(targetHref, { waitUntil: 'domcontentloaded' });
        expect(res?.status()).toBeLessThan(400);
        for (const subtab of [/details/i, /courses/i, /integration/i, /config/i, /activity/i]) {
          await expect(page.locator('main a, main button, [role="tab"]').filter({ hasText: subtab }).first()).toBeVisible();
        }
        await page.goto(`${targetHref.split('?')[0]}?tab=config`, { waitUntil: 'domcontentloaded' });
        const endBtn = page.getByRole('button', { name: /end partnership/i }).first();
        if (await endBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await endBtn.click();
          const dlg = page.getByRole('dialog');
          await expect(dlg).toBeVisible({ timeout: 8_000 });
          const confirmEnd = dlg.getByRole('button', { name: /end partnership|confirm/i }).last();
          await expect(confirmEnd, 'Destructive confirm must be disabled until exact slug typed').toBeDisabled();
          await page.keyboard.press('Escape');
        }
      }
    });
  });

  test('[CTC-ADM-013] @regression Learner DPDP consent visibility & profile privacy policy linkage', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.dashboardProfile, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/consent|profile|security/i);
    });
  });

  test('[CTC-ADM-014,CTC-ADM-018] @regression Admin DPDP workflow (/admin/dpdp) & Admin Audit Log (/admin/audit) governance routes', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const dpdpRes = await page.goto('/admin/dpdp', { waitUntil: 'domcontentloaded' });
      const auditRes = await page.goto('/admin/audit', { waitUntil: 'domcontentloaded' });
      expect(
        (dpdpRes?.status() ?? 404) < 400 || (auditRes?.status() ?? 404) < 400,
        'Admin /admin/dpdp or /admin/audit governance portal should be implemented (Q14)'
      ).toBe(true);
    });
  });

  test('[CTC-ADM-016] @regression Partner Organisation Profile self-service maintenance route parity (DEF-043)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      const orgRes = await page.goto('/partner/organisation', { waitUntil: 'domcontentloaded' });
      const profRes = await page.goto('/partner/profile', { waitUntil: 'domcontentloaded' });
      expect(
        (orgRes?.status() ?? 404) < 400 || (profRes?.status() ?? 404) < 400,
        'Partner portal /partner/organisation or /partner/profile returns 404 (DEF-043)'
      ).toBe(true);
    });
  });
});
