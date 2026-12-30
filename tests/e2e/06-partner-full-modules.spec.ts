import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { openLiveRoleContext } from '@workflows/fullPlatformFlow';

/**
 * Full Partner & PIC Ecosystem Coverage + Negative Scenarios:
 * - Covers ALL 8 Partner nav menus: Overview, Proposals, Courses, Course Changes,
 *   Enrollments, Agencies, Picklists, Integration (+ developer docs)
 * - Covers /partner/courses/<slug> tabs ('Course page' + 'Registration & approvals' policies)
 * - Covers Partner EOI, Course Proposal, Picklist JSON upload, Integration SSO URL negatives
 * - Verifies no Partner self-publish bypass & cross-partner course IDOR isolation
 * - Verifies PIC console (/pic) & public Partner directory profile (/partners/<slug>)
 */
test.describe('Full Coverage · Partner Portal, Tabs, Sub-Modules & Negatives', () => {
  test('[REQ-PFULL-001] Partner visits every nav menu, sub-tab & developer docs + public /partners profile', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const { context, page } = await openLiveRoleContext(
      browser,
      'partner',
      STATIC_DATA.routes.partnerHome,
      mailpit
    );
    try {
      const partner = new PartnerPage(page);

      await test.step('1. Navigate all 8 Partner nav menus (Overview -> Integration)', async () => {
        await partner.verifyAllPortalMenus();
      });

      await test.step('2. Verify /partner/courses & /partner/enrollments filter & Export CSV controls', async () => {
        await partner.openCourses();
        await expect(page.locator('main').getByRole('button', { name: /export csv/i }).first()).toBeVisible();
        await expect(
          page.locator('main').getByRole('combobox').filter({ hasText: /all statuses/i }).first()
        ).toBeVisible();

        const ownCourseHref = await page
          .locator('main a[href^="/partner/courses/"]')
          .first()
          .getAttribute('href')
          .catch(() => null);

        await partner.openEnrollments();
        await expect(page.locator('main').getByRole('button', { name: /export csv/i }).first()).toBeVisible();
        await expect(
          page.locator('main').getByRole('combobox').filter({ hasText: /all courses/i }).first()
        ).toBeVisible();

        const targetSlug = ownCourseHref
          ? ownCourseHref.split('/').filter(Boolean).pop()!
          : (AccountStore.load().lastCourse?.slug || '');
        if (targetSlug) {
          await partner.verifyCourseManageTabs(targetSlug);
        }
      });

      await test.step('3. Verify Integration sub-sections & developer guide pages load HTTP 200', async () => {
        await partner.openIntegration();
        for (const label of [/test drive/i, /learner sign-in/i, /api access/i, /webhook/i]) {
          await expect(page.locator('main').getByText(label).first()).toBeVisible();
        }
        for (const guideRoute of [
          '/partner/integration/guide',
          '/partner/integration/guide/sign-in',
          '/partner/integration/guide/quickstart',
          '/partner/integration/guide/webhooks',
        ]) {
          const res = await page.goto(guideRoute, { waitUntil: 'domcontentloaded' });
          expect(res?.status(), `GET ${guideRoute}`).toBeLessThan(400);
        }
      });

      await test.step('4. Verify PIC console (/pic) & public Partner profile directory', async () => {
        const picCtx = await openLiveRoleContext(browser, 'pic', STATIC_DATA.routes.picHome, mailpit);
        try {
          const pic = new PicPage(picCtx.page);
          await pic.openConsole();
          await expect(picCtx.page.locator('main')).toContainText(/course review|review|accepted/i, {
            timeout: 15_000,
          });
        } finally {
          await picCtx.context.close();
        }

        const partnerSlug = AccountStore.load().partner?.slug || Env.staticPartnerSlug;
        if (partnerSlug) {
          await page.goto(`/partners/${encodeURIComponent(partnerSlug)}`, { waitUntil: 'domcontentloaded' });
          await expect(page.locator('main')).toBeVisible();
          const courseSlug = AccountStore.load().lastCourse?.slug;
          if (courseSlug) {
            await page.goto(`/courses/${encodeURIComponent(courseSlug)}`, { waitUntil: 'domcontentloaded' });
            const details = new CourseDetailsPage(page);
            await details.verifyAllCourseDetailTabs();
          }
        }
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-PFULL-002] Partner Negative Matrix: /eoi, Proposals, Picklists, Agencies, Integration & Cross-Partner Isolation', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);

    await test.step('1. Public /eoi Step 1 rejects empty submission, invalid phone & bad website URL', async () => {
      const guestCtx = await browser.newContext(defaultContextOptions());
      const guestPage = await guestCtx.newPage();
      try {
        await guestPage.goto(STATIC_DATA.routes.eoiPartner, { waitUntil: 'domcontentloaded' });
        await guestPage.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(guestPage.getByText(/required|enter|please/i).first()).toBeVisible({ timeout: 8_000 });

        await guestPage.locator('main input[type="tel"]').first().fill('12345');
        await guestPage.locator('main input[type="url"]').first().fill('not-a-valid-url');
        await guestPage.locator('main').getByRole('button', { name: /^next/i }).first().click();
        const urlInvalid = await guestPage
          .locator('main input[type="url"]')
          .first()
          .evaluate((el: HTMLInputElement) => !el.checkValidity())
          .catch(() => false);
        const hasErr = await guestPage
          .getByText(/valid|url|phone|10|required/i)
          .first()
          .isVisible()
          .catch(() => false);
        expect(urlInvalid || hasErr).toBe(true);
      } finally {
        await guestCtx.close();
      }
    });

    const { context, page } = await openLiveRoleContext(
      browser,
      'partner',
      STATIC_DATA.routes.partnerHome,
      mailpit
    );
    const badPicklistPath = path.join(os.tmpdir(), `invalid-picklist-${Date.now()}.txt`);
    fs.writeFileSync(badPicklistPath, 'NOT VALID JSON {{', 'utf8');
    try {
      const partner = new PartnerPage(page);

      await test.step('2. Proposals: Partner cannot self-publish & Step 1 blocks blank submission', async () => {
        await partner.openProposals();
        await expect(page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);
        await partner.expectProposalEmptyStep1Blocked();
      });

      await test.step('3. Agencies: Onboard modal blocks empty/invalid email cleanly without saving', async () => {
        await partner.openAgencies();
        await page.getByRole('button', { name: /onboard|add.*agency|new agency/i }).first().click();
        const dlg = page.getByRole('dialog');
        await expect(dlg).toBeVisible({ timeout: 10_000 });
        await dlg.getByRole('button', { name: /create|submit|save/i }).first().click();
        await expect(dlg.getByText(/required|enter|valid|please/i).first())
          .toBeVisible({ timeout: 5_000 })
          .catch(async () => {
            const invalid = await dlg
              .locator('input')
              .first()
              .evaluate((el: HTMLInputElement) => !el.checkValidity());
            expect(invalid).toBe(true);
          });
        await page.keyboard.press('Escape');
      });

      await test.step('4. Picklists downloads valid sample JSON, rejects non-JSON & Integration blocks invalid SSO URL', async () => {
        const sampleRes = await request.get(`${Env.baseUrl}/samples/picklist-template.json`);
        expect(sampleRes.status()).toBe(200);
        const sampleBody = JSON.parse(await sampleRes.text());
        expect(sampleBody).toBeTruthy();

        await partner.expectInvalidPicklistRejected(badPicklistPath);
        await partner.expectIntegrationInvalidSsoUrlBlocked();
      });

      await test.step('5. Cross-Partner isolation: Partner cannot manage another partner course slug (IDOR guard)', async () => {
        const currentSlug = AccountStore.load().lastCourse?.slug || '';
        const otherSlug = currentSlug === 'icc-action-dynamics' ? 'test-course-nonexistent-other' : 'icc-action-dynamics';
        const res = await page.goto(`/partner/courses/${encodeURIComponent(otherSlug)}`, {
          waitUntil: 'domcontentloaded',
        });
        await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
        const body = (await page.locator('body').innerText().catch(() => '')) ?? '';
        const blocked =
          [403, 404].includes(res?.status() ?? 200) ||
          /something went wrong|couldn['’]t load|not found|forbidden|unauthorized|404|back to|my courses/i.test(body) ||
          !page.url().includes(otherSlug);
        expect(blocked, `Partner must not manage unrelated course "${otherSlug}"`).toBe(true);
        expect(body.toLowerCase()).not.toContain('edit course');
      });
    } finally {
      if (fs.existsSync(badPicklistPath)) fs.unlinkSync(badPicklistPath);
      await context.close();
    }
  });
});
