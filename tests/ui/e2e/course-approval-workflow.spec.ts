import { test, expect } from '@playwright/test';
import { openRoleContext } from '@fixtures/auth.fixture';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import { AdminPage } from '@pages/AdminPage';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { Env } from '@utils/EnvUtil';
import { RunState } from '@utils/RunState';
import { STATIC_DATA } from '@data/staticData';

/**
 * Full Closed-Loop Course Cycle (Section 10: Sequential Dependent Execution).
 * Reuses the tracked Partner, PIC, Admin, and Learner accounts from RunState / storageState
 * and emits crisp live radio checkmarks at every step.
 */
test.describe.serial('E2E · Course Approval & Publish Cycle', () => {
  test('[REQ-E2E-CRS-001] Partner verifies published ICC course & SSO integration tab', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'partner');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first (asks for Partner 2FA)');
      const partner = new PartnerPage(page);

      await test.step('1. Open /partner/courses and confirm published course(s) exist', async () => {
        await partner.openCourses();
        await expect(page.getByText(/published/i).first()).toBeVisible();
        RunState.recordAccount({
          role: 'partner',
          email: Env.staticPartnerEmail || 'partner@configured',
          mode: 'static',
          slug: Env.staticPartnerSlug,
        });
      });

      await test.step('2. Open /partner/integration and confirm SSO/API/Webhook section is live', async () => {
        await partner.openIntegration();
        await expect(page.getByText(/learner sign-in|sso/i).first()).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-CRS-002] PIC committee console verifies review queue & history', async ({ browser }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'pic');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first (asks for PIC 2FA)');
      const pic = new PicPage(page);
      await test.step('1. Open /pic and confirm queue/history view renders', async () => {
        await pic.openConsole();
        await expect(page.getByText(/review|proposal|history/i).first()).toBeVisible();
        RunState.recordAccount({
          role: 'pic',
          email: Env.staticPicEmail || 'pic@configured',
          mode: 'static',
        });
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-CRS-003] Admin confirms Partner In-portal SSO enabled & course Published', async ({
    browser,
  }) => {
    const { context, page, hasSavedAuth } = await openRoleContext(browser, 'admin');
    try {
      test.skip(!hasSavedAuth, 'Run `npm run run:swayam -- --suite=static` first (asks for Admin 2FA)');
      const admin = new AdminPage(page);

      await test.step('1. Open Partner Config and confirm In-portal enrollment = Enabled', async () => {
        await admin.openPartnerConfig(Env.staticPartnerSlug);
        const sw = page.getByRole('switch', { name: /in-portal enrollment/i }).first();
        await expect(sw).toHaveAttribute('aria-checked', 'true');
        RunState.recordAccount({
          role: 'admin',
          email: Env.staticAdminEmail || 'admin@configured',
          mode: 'static',
        });
      });

      await test.step('2. Confirm ICC Action Dynamics status = Published in /admin/courses', async () => {
        await admin.expectCoursePublished('ICC Action Dynamics');
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-E2E-CRS-004] Learner sees published Partner course LIVE in frontend /catalog', async ({
    page,
  }) => {
    const catalog = new CatalogPage(page);
    const details = new CourseDetailsPage(page);

    await test.step('1. Poll public /catalog?q=ICC for live published course (ISR-safe)', async () => {
      await catalog.waitForPublishedPage(
        `${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(Env.smokeSearchTerm)}`,
        'ICC Action Dynamics'
      );
    });

    await test.step('2. Open course detail page and confirm Partner name, Free badge & CTA', async () => {
      await catalog.openCourseByTitle('ICC Action Dynamics');
      await details.expectCourseTitle(/ICC Action Dynamics/i);
      await details.expectFreeBadge();
      await expect(page.getByText(/KT Demo Learning Partner Pvt Ltd/i).first()).toBeVisible();
      RunState.recordEntity({
        kind: 'course',
        title: 'ICC Action Dynamics',
        slugOrId: 'icc-action-dynamics',
        url: page.url(),
        status: 'VERIFIED LIVE ON FRONTEND',
      });
    });
  });
});
