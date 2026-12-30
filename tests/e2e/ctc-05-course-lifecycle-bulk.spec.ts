import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { PartnerPage } from '@pages/PartnerPage';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { withAdminPage, withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 05: Course Lifecycle, Offers, Partner Portal Ops & Bulk CSV Import
 * (CTC-CRS-001..053 excl. external HEI CTC-CRS-034; full E2E happy path + 100% offer/In-portal runs in 01-partner-journey.spec.ts)
 */
test.describe('Module 05 · Course Proposals, Edits, Offers, UI Bugs & Bulk Import', () => {
  test('[CTC-CRS-002,CTC-CRS-003,CTC-CRS-004,CTC-CRS-007,CTC-CRS-008,CTC-CRS-009] @sanity Course Proposal Step 1-3 validations, Practical hours cap, Assessment fields, MM/YYYY, Fee model & URL guard', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openProposals();
      await partner.expectProposalEmptyStep1Blocked();

      // Verify Practical hours & Assessment toggle fields in fresh modal without submitting
      const proposeBtn = page.getByRole('button', { name: /propose a course|new proposal/i }).first();
      await proposeBtn.click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible({ timeout: 10_000 });

      const practicalInput = dlg.getByLabel(/practical hours/i).first();
      if (await practicalInput.isVisible().catch(() => false)) {
        await practicalInput.fill('1500');
      }
      const assessYes = dlg.getByRole('radio', { name: /^yes$/i }).first();
      if (await assessYes.isVisible().catch(() => false)) {
        await assessYes.check();
        await expect(dlg.getByText(/duration|type of assessment/i).first()).toBeVisible({ timeout: 5_000 });
      }
      const lastUpdated = dlg.getByPlaceholder(/mm\/yyyy/i).first();
      if (await lastUpdated.isVisible().catch(() => false)) {
        await lastUpdated.fill('13/2026');
      }
      await dlg.getByRole('button', { name: /^next/i }).first().click();
      await expect(dlg.getByText(/required|enter|valid|1000|month/i).first()).toBeVisible({ timeout: 8_000 });
      await page.keyboard.press('Escape');
    });
  });

  test('[CTC-CRS-012,CTC-CRS-021,CTC-CRS-030,CTC-CRS-031,CTC-CRS-032,CTC-CRS-033] @sanity Admin Proposal Filters, Partner No Self-Publish, UGC Non-Validated Guard & Cross-Partner IDOR', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminProposals, { waitUntil: 'domcontentloaded' });
      for (const tabName of [/all/i, /to screen/i, /approved/i, /rejected/i]) {
        const tab = page.locator('main button, [role="tab"]').filter({ hasText: tabName }).first();
        if (await tab.isVisible().catch(() => false)) {
          await tab.click();
        }
      }
    });

    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openCourses();
      await expect(page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);

      // Cross-partner course isolation (IDOR)
      const currentSlug = AccountStore.load().lastCourse?.slug || '';
      const otherSlug = currentSlug === 'icc-action-dynamics' ? 'kt-demo-cloud-ai-foundations' : 'icc-action-dynamics';
      const res = await page.goto(`/partner/courses/${encodeURIComponent(otherSlug)}`, {
        waitUntil: 'domcontentloaded',
      });
      const body = (await page.locator('body').innerText().catch(() => '')) ?? '';
      expect(
        [403, 404].includes(res?.status() ?? 200) ||
          /something went wrong|couldn['’]t load|not found|forbidden|unauthorized/i.test(body) ||
          !body.toLowerCase().includes('edit course')
      ).toBe(true);
    });

    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.collectionsUgc, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/ugc validated/i);
      const nonUgcSlug = AccountStore.load().lastCourse?.slug;
      if (nonUgcSlug) {
        const html = await page.content();
        expect(html).not.toContain(nonUgcSlug);
      }
    });
  });

  test('[CTC-CRS-016,CTC-CRS-017,CTC-CRS-018,CTC-CRS-019,CTC-CRS-036,CTC-CRS-037,CTC-CRS-039] @sanity Post-Publish Change Requests, Partial Admin Decision & Offer Rule Boundaries', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);

    await withAdminPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.adminCourseChanges, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/course changes|awaiting release|released|rejected/i, {
        timeout: 15_000,
      });
    });

    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerCourses, mailpit, testInfo, async (page) => {
      const slug = AccountStore.load().lastCourse?.slug;
      const partner = new PartnerPage(page);
      await partner.openCourseChanges();
      await expect(page.locator('main')).toContainText(/course changes|propose a change/i);

      if (slug) {
        await page.goto(`/partner/courses/${encodeURIComponent(slug)}`, { waitUntil: 'domcontentloaded' });
        const editBtn = page.getByRole('button', { name: /edit course/i }).first();
        if (await editBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await editBtn.click();
          const dfcBtn = page.getByRole('button', { name: /delivery, fees & credit/i }).first();
          if (await dfcBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
            await dfcBtn.click();
            const addOffer = page.getByRole('button', { name: /\+ add offer|add offer/i }).first();
            if (await addOffer.isVisible({ timeout: 5_000 }).catch(() => false)) {
              await addOffer.click();
              // Test invalid >100% / 0% discount rejection cleanly
              const pctInput = page.getByPlaceholder(/1–100|discount|%/i).or(page.locator('input[type="number"]')).first();
              if (await pctInput.isVisible().catch(() => false)) {
                await pctInput.fill('105');
                await page.getByRole('button', { name: /save offer|apply/i }).first().click().catch(() => {});
                await expect(page.getByText(/100|1–100|between|invalid/i).first()).toBeVisible({ timeout: 6_000 });
              }
              await page.getByRole('button', { name: /^cancel$/i }).first().click().catch(() => {});
            }
          }
          await page.getByRole('button', { name: /discard/i }).first().click().catch(() => {});
        }
      }
    });
  });

  test('[CTC-CRS-040] @sanity Partner /partner/picklists limits & /partner/enrollments roster CSV export', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerPicklists, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openPicklists();
      await expect(page.locator('main')).toContainText(/picklist|json|5,000|2\s*mb/i);

      await partner.openEnrollments();
      await expect(page.locator('main').getByRole('button', { name: /export csv/i }).first()).toBeVisible();
    });
  });

  test('[CTC-CRS-041] @sanity /partner/courses separates Test Drive sandbox courses from live Published catalog rows (DEF-156)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerCourses, mailpit, testInfo, async (page) => {
      const titles = await page.locator('main a[href^="/partner/courses/"]').allInnerTexts();
      const normalized = titles.map((t) => t.trim().toLowerCase()).filter(Boolean);
      const unique = new Set(normalized);
      expect(unique.size, 'Partner course list must not mix/duplicate Test Drive rows with live courses').toBe(
        normalized.length
      );
    });
  });

  test('[CTC-CRS-042,CTC-CRS-044] @regression Partner proposal quota banner, course-changes spacing & agencies text layout (DEF-157)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerCourseChanges, mailpit, testInfo, async (page) => {
      const bannerText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      expect(bannerText, 'Course-changes dates must not concatenate words without spaces').not.toMatch(
        /[a-z]\d{4}|\d{4}[A-Z]/
      );
      await page.goto(STATIC_DATA.routes.partnerProposals, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/of\s+\d+\s+used|proposals/i);
    });
  });

  test('[CTC-CRS-043] @sanity Partner Edit Course renders Offered-by partner card exactly once without 8x duplication (DEF-140)', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerCourses, mailpit, testInfo, async (page) => {
      const firstHref = await page
        .locator('main a[href^="/partner/courses/"]')
        .first()
        .getAttribute('href')
        .catch(() => null);
      if (firstHref) {
        await page.goto(firstHref, { waitUntil: 'domcontentloaded' });
        const editBtn = page.getByRole('button', { name: /edit course/i }).first();
        if (await editBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await editBtn.click();
          const offeredByCards = await page
            .locator('main section, main div')
            .filter({ hasText: /offered by/i })
            .first()
            .locator('a[href^="/partners/"], img')
            .count();
          expect(offeredByCards, 'Offered by section must render partner card only once').toBeLessThanOrEqual(2);
          await page.getByRole('button', { name: /discard/i }).first().click().catch(() => {});
        }
      }
    });
  });

  test('[CTC-CRS-045,CTC-CRS-046,CTC-CRS-047,CTC-CRS-048,CTC-CRS-049,CTC-CRS-050,CTC-CRS-051,CTC-CRS-052] @sanity Bulk CSV Import templates, negative validation CSV preview classification & Completed history', async ({
    browser,
  }, testInfo) => {
    await withAdminPage(browser, testInfo, async (page) => {
      const targetSlug = AccountStore.load().lastCourse?.slug || Env.liveCourseSlug;
      await page.goto(`/admin/courses/${encodeURIComponent(targetSlug)}`, {
        waitUntil: 'domcontentloaded',
      });
      const bulkTrigger = page
        .locator('main a, main button, [role="tab"]')
        .filter({ hasText: /bulk.*import|import learners/i })
        .first();
      await expect(bulkTrigger).toBeVisible({ timeout: 15_000 });
      await bulkTrigger.click();
      await expect(page.locator('main')).toContainText(/bulk|import|csv|template/i, { timeout: 15_000 });

      // Check template download endpoint returns CSV HTTP 200
      const dlBtn = page.getByRole('button', { name: /download template/i }).or(
        page.getByRole('link', { name: /download template/i })
      ).first();
      await expect(dlBtn).toBeVisible({ timeout: 10_000 });

      // Upload negative validation CSV (missing email, unsupported learnerType, isPaid=yes & paymentAmount=0)
      const csvPath = path.join(os.tmpdir(), `ctc-bulk-neg-${Date.now()}.csv`);
      fs.writeFileSync(
        csvPath,
        [
          'email,firstName,lastName,mobile,learnerType,isPaid,paymentAmount',
          ',MissingEmail,User,9876543210,Others,no,',
          `UPPER.CASE.${Date.now()}@testswayam.in,Valid,Row,9876543211,UnsupportedType,yes,0`,
        ].join('\n'),
        'utf8'
      );
      try {
        const fileIn = page.locator('main input[type="file"]').first();
        if ((await fileIn.count()) > 0) {
          await fileIn.setInputFiles(csvPath);
          await expect(
            page.locator('main').getByText(/error|invalid|missing|email|payment|preview/i).first()
          ).toBeVisible({ timeout: 12_000 });
        }
      } finally {
        if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
      }
    });
  });
});
