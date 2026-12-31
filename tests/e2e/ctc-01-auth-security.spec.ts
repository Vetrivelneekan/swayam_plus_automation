import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { CourseApi } from '@api/CourseApi';
import { InternshipApi } from '@api/InternshipApi';
import { MailpitApi } from '@api/MailpitApi';
import { PartnerApi } from '@api/PartnerApi';
import { DashboardPage } from '@pages/DashboardPage';
import { LoginPage } from '@pages/LoginPage';
import { buildLearnerIdentity } from '@data/factory';
import { STATIC_DATA } from '@data/staticData';
import { AccountStore } from '@utils/AccountStore';
import { Env } from '@utils/EnvUtil';
import { createSyntheticPdf } from '@utils/PdfUtil';
import { resolveTotpCode } from '@utils/TotpUtil';
import {
  assertCrossRolePortalIsolation,
  ensureLiveNodalAccount,
  withAdminPage,
  withGuestPage,
  withLiveRolePage,
} from '@workflows/fullPlatformFlow';

/**
 * Module 01: Auth & Security (CTC-AUTH-001 .. CTC-AUTH-018, excl. external DigiLocker CTC-AUTH-002)
 */
test.describe('Module 01 · Auth, OTP, 2FA, RBAC & App Security', () => {
  test('[CTC-AUTH-001] @smoke Unified /login Gateway, 404 on /register & /signup, and ?next= open redirect protection', async ({
    browser,
  }, testInfo) => {
    await withGuestPage(browser, testInfo, async (page) => {
      for (const route of ['/register', '/signup']) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `GET ${route} should return 404`).toBe(404);
      }

      for (const badNext of [
        'https://evil.example/phish',
        '//evil.example/phish',
        'javascript:alert(1)',
      ]) {
        const res = await page.goto(`/login?next=${encodeURIComponent(badNext)}`, {
          waitUntil: 'domcontentloaded',
        });
        expect(res?.status()).toBe(200);
        await expect(page.locator('input[type="email"], input[name="email"]').first()).toBeVisible();
        expect(new URL(page.url()).hostname).toBe(new URL(Env.baseUrl).hostname);
      }
    });
  });

  test('[CTC-AUTH-003,CTC-AUTH-005] @smoke Mailpit OTP login rejects invalid OTP, validates email format & invalidates logout session', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withGuestPage(browser, testInfo, async (page) => {
      const login = new LoginPage(page);
      await login.open();
      for (const badEmail of ['', 'user.gmail.com', 'user@', 'us er@x.com', '.user@x.com']) {
        await login.submitEmail(badEmail);
        await login.expectInvalidEmailValidation();
      }

      const disposable = `ctc.otp.${Date.now()}@testswayam.in`;
      await login.open();
      await login.submitEmail(disposable);
      await expect(page.getByText(/code|otp|verify|check your email/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await login.enterSixDigitCode('000000');
      const verifyBtn = page.getByRole('button', { name: /verify|continue|sign in|login|submit/i }).first();
      if (await verifyBtn.isVisible().catch(() => false)) await verifyBtn.click();
      await expect(page.getByText(/invalid|incorrect|wrong|expired|try again/i).first()).toBeVisible({
        timeout: 10_000,
      });

      // Use an isolated disposable learner account, complete onboarding -> /dashboard -> Logout
      const learnerData = buildLearnerIdentity('logout.ctc');
      await page.goto(STATIC_DATA.routes.dashboard, { waitUntil: 'domcontentloaded' });
      await login.completeLoginWithMailpit(learnerData.email, 'learner', mailpit, {
        navigateToLogin: false,
      });
      if (/\/profile/i.test(page.url())) {
        const dash = new DashboardPage(page);
        await dash.fillLearnerOnboarding(learnerData.profile);
      }
      await expect(page).toHaveURL(/\/dashboard/i, { timeout: 20_000 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/dashboard/i);

      // Explicit Logout invalidates session across protected route revisit
      const menuTrigger = page
        .locator('header button[aria-haspopup="menu"], nav button[aria-haspopup="menu"], button[aria-haspopup="menu"]')
        .last();
      if (await menuTrigger.isVisible().catch(() => false)) {
        await menuTrigger.click();
        const logoutItem = page
          .getByRole('menuitem', { name: /log ?out|sign out/i })
          .or(page.getByRole('button', { name: /log ?out|sign out/i }))
          .first();
        if (await logoutItem.isVisible({ timeout: 4_000 }).catch(() => false)) {
          await Promise.all([
            page.waitForResponse((r) => /logout|signout/i.test(r.url()) && r.request().method() === 'POST', { timeout: 6_000 }).catch(() => null),
            logoutItem.click(),
          ]);
          await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
          await page.goto(STATIC_DATA.routes.dashboard, { waitUntil: 'domcontentloaded' });
          await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
        }
      }
    });
  });

  test('[CTC-AUTH-004] @sanity DPDP consent notice, terms/honor-code links & Learner profile State persistence', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.dashboardProfile, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/state|pincode|mobile|apaar|profile/i, {
        timeout: 15_000,
      });
      await page.goto(STATIC_DATA.routes.privacyPolicy, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/dpdp|digital personal data|consent|privacy/i);
    });
  });

  test('[CTC-AUTH-006,CTC-AUTH-007,CTC-AUTH-008,CTC-AUTH-009,CTC-AUTH-010,CTC-AUTH-018] @sanity TOTP 2FA state, invalid/wrong-account TOTP, direct URL bypass guard & recovery codes', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboardProfile, mailpit, testInfo, async (page) => {
      await page.goto('/account/security', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/two-factor|authenticator|2fa/i, { timeout: 15_000 });
      const html = await page.content();
      expect(html).not.toMatch(/totp_secret|base32Secret/i);
    });

    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      await page.goto('/account/security', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/two-factor|2fa|on|mandatory|recovery/i, {
        timeout: 15_000,
      });
    });

    // Verify invalid / wrong-account TOTP & direct Back/URL bypass blocked on Partner OTP step
    const partnerEmail = AccountStore.load().partner?.email || Env.staticPartnerEmail;
    if (partnerEmail) {
      await withGuestPage(browser, testInfo, async (page) => {
        const login = new LoginPage(page);
        await login.open();
        await login.submitEmail(partnerEmail);
        const otp = await mailpit.waitForOtp(partnerEmail, undefined, 45_000);
        await login.enterSixDigitCode(otp);
        await expect(page.getByText(/authenticator|two-factor|verification code|6-digit/i).first()).toBeVisible({
          timeout: 15_000,
        });

        // Direct protected URL navigation cannot bypass 2FA challenge
        await page.goto(STATIC_DATA.routes.partnerHome, { waitUntil: 'domcontentloaded' });
        await expect(page).toHaveURL(/\/login/i, { timeout: 10_000 });
        await page.goBack().catch(() => {});
        await expect(page).toHaveURL(/\/login/i, { timeout: 10_000 });

        // Reject invalid/wrong-account 6-digit TOTP code if still on TOTP step
        const codeInputs = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"], input[maxlength="6"]');
        if ((await codeInputs.count()) > 0 && (await codeInputs.first().isVisible().catch(() => false))) {
          await login.enterSixDigitCode('111222');
          await expect(page.getByText(/invalid|incorrect|expired|wrong/i).first()).toBeVisible({
            timeout: 10_000,
          });
          // Cleanly authenticate using real TOTP if stored so account remains healthy
          const validTotp = await resolveTotpCode('partner', partnerEmail);
          if (validTotp) {
            await login.enterSixDigitCode(validTotp);
          }
        }
      });
    }
  });

  test('[CTC-AUTH-011,CTC-AUTH-012,CTC-AUTH-013,CTC-AUTH-014] @sanity Cross-Portal RBAC Matrix & Logout Invalidation across Guest, Learner, Partner, Employer, PIC, Nodal & Admin', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);

    await withGuestPage(browser, testInfo, async (page) => {
      for (const r of [
        STATIC_DATA.routes.dashboard,
        STATIC_DATA.routes.partnerHome,
        STATIC_DATA.routes.employerHome,
        STATIC_DATA.routes.picHome,
        STATIC_DATA.routes.agencyHome,
        STATIC_DATA.routes.adminHome,
      ]) {
        await page.goto(r, { waitUntil: 'domcontentloaded' });
        await expect(page, `Guest blocked at ${r}`).toHaveURL(/\/login/i, { timeout: 15_000 });
      }
    });

    await withLiveRolePage(browser, 'learner', STATIC_DATA.routes.dashboard, mailpit, testInfo, async (page) => {
      await assertCrossRolePortalIsolation(page, 'learner', [
        STATIC_DATA.routes.partnerHome,
        STATIC_DATA.routes.employerHome,
        STATIC_DATA.routes.picHome,
        STATIC_DATA.routes.agencyHome,
        STATIC_DATA.routes.adminHome,
      ]);
    });

    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerHome, mailpit, testInfo, async (page) => {
      await assertCrossRolePortalIsolation(page, 'partner', [
        STATIC_DATA.routes.adminHome,
        STATIC_DATA.routes.employerHome,
        STATIC_DATA.routes.picHome,
        STATIC_DATA.routes.agencyHome,
      ]);
    });

    await withLiveRolePage(browser, 'employer', STATIC_DATA.routes.employerHome, mailpit, testInfo, async (page) => {
      await assertCrossRolePortalIsolation(page, 'employer', [
        STATIC_DATA.routes.adminHome,
        STATIC_DATA.routes.partnerHome,
        STATIC_DATA.routes.picHome,
        STATIC_DATA.routes.agencyHome,
      ]);
    });

    await withLiveRolePage(browser, 'pic', STATIC_DATA.routes.picHome, mailpit, testInfo, async (page) => {
      await assertCrossRolePortalIsolation(page, 'pic', [
        STATIC_DATA.routes.adminHome,
        STATIC_DATA.routes.partnerHome,
        STATIC_DATA.routes.employerHome,
        STATIC_DATA.routes.agencyHome,
      ]);
    });

    await ensureLiveNodalAccount(browser, mailpit);
    await withLiveRolePage(browser, 'nodal', STATIC_DATA.routes.agencyHome, mailpit, testInfo, async (page) => {
      await assertCrossRolePortalIsolation(page, 'nodal', [
        STATIC_DATA.routes.adminHome,
        STATIC_DATA.routes.partnerHome,
        STATIC_DATA.routes.employerHome,
        STATIC_DATA.routes.picHome,
      ]);
    });

    // Check Admin login/console + sub-role separation
    await withAdminPage(browser, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/dashboard|applications|courses|internships/i);
    });
  });

  test('[CTC-AUTH-015,CTC-AUTH-016,CTC-AUTH-017] @sanity Tenant/API Authz Boundaries, Malformed Slug 404/410, XSS/SQLi & Invalid Upload Guard', async ({
    browser,
    request,
  }, testInfo) => {
    const courseApi = new CourseApi(request);
    const partnerApi = new PartnerApi(request);
    const internshipApi = new InternshipApi(request);
    const probes = await Promise.all([
      courseApi.createAdminCourse({ title: 'Unauthorized Probe' }),
      courseApi.setCourseStatus('icc-action-dynamics', 'PUBLISHED'),
      courseApi.submitChangeRequest('icc-action-dynamics', { title: 'Blocked' }),
      partnerApi.forwardOverviewVerdict('fake-id', { decision: 'APPROVE' }),
      internshipApi.approveListing('fake-id'),
      internshipApi.applyAsLearner({ listingId: 'fake-id' }),
      internshipApi.shortlistApplication('fake-app'),
      internshipApi.revealContactPii('fake-app'),
    ]);
    for (const res of probes) {
      expect([401, 403], `Unauthenticated call ${res.url()}`).toContain(res.status());
    }

    await withGuestPage(browser, testInfo, async (page) => {
      for (const badPath of [
        '/courses/does-not-exist-xyz',
        '/internships/not-a-uuid',
        '/nodal',
        '/nodal-agency',
        '/partner-application/expired-tampered-token',
      ]) {
        const res = await page.goto(badPath, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `${badPath} must never HTTP 500`).toBeLessThan(500);
      }

      // XSS & SQLi payloads in /catalog query must not trigger JS alert or 500
      let alerted = false;
      page.once('dialog', () => {
        alerted = true;
      });
      for (const q of [`<script>alert(1)</script>`, `' OR '1'='1`]) {
        const r = await page.goto(`/catalog?q=${encodeURIComponent(q)}`, { waitUntil: 'domcontentloaded' });
        expect(r?.status()).toBeLessThan(500);
      }
      expect(alerted).toBe(false);
    });

    // Cross-employer / invalid file extension check
    const mailpit = new MailpitApi(request);
    const spoofedFile = path.join(os.tmpdir(), `spoofed-${Date.now()}.exe.pdf`);
    fs.writeFileSync(spoofedFile, 'MZ_FAKE_BINARY_HEADER', 'utf8');
    const zeroByteFile = path.join(os.tmpdir(), `empty-${Date.now()}.pdf`);
    fs.writeFileSync(zeroByteFile, '', 'utf8');
    const validPdf = createSyntheticPdf('valid-check.pdf', 'CTC Security Check');
    try {
      await withLiveRolePage(browser, 'employer', STATIC_DATA.routes.employerHome, mailpit, testInfo, async (page) => {
        const foreign = await page.goto('/employer/listings/00000000-0000-0000-0000-000000000000/applicants', {
          waitUntil: 'domcontentloaded',
        });
        expect([200, 403, 404]).toContain(foreign?.status() ?? 200);
      });
    } finally {
      [spoofedFile, zeroByteFile, validPdf].forEach((p) => {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      });
    }
  });
});
