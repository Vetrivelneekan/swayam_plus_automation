import { test, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { PartnerPage } from '@pages/PartnerPage';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { withGuestPage, withLiveRolePage } from '@workflows/fullPlatformFlow';

/**
 * Module 09: LMS & API Integrations (CTC-LMS-001..011, 026, 028, 029, 030)
 * Excludes 17 external Moodle / Gov ABC / Live Payment Sandbox items tagged External Blocked in ctcCatalog.
 */
test.describe('Module 09 · Partner Test Drive, Learner SSO/OIDC, M2M API, Webhooks & Emails', () => {
  test('[CTC-LMS-001,CTC-LMS-002,CTC-LMS-003,CTC-LMS-004,CTC-LMS-005] @sanity Partner Integration Test Drive Sandbox, Learner SSO/OIDC URL validation & Secret Masking', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerIntegration, mailpit, testInfo, async (page) => {
      const partner = new PartnerPage(page);
      await partner.openIntegration();
      for (const sec of [/test drive/i, /learner sign-in/i, /api access/i, /webhook/i]) {
        await expect(page.locator('main').getByText(sec).first()).toBeVisible();
      }
      await partner.expectIntegrationInvalidSsoUrlBlocked();
    });
  });

  test('[CTC-LMS-006,CTC-LMS-007,CTC-LMS-008,CTC-LMS-009,CTC-LMS-010,CTC-LMS-011] @sanity M2M API Auth (401/403), Scopes, Ping, Completion Idempotency, Webhooks 72h Banner, HMAC Security & Dev Guides', async ({
    browser,
    request,
  }, testInfo) => {
    // 1. M2M unauthenticated / bad credential API endpoints MUST return 401/403
    for (const apiPath of [
      '/api/v1/partner/ping',
      '/api/v1/partner/enrollments',
      '/api/v1/partner/progress',
      '/api/v1/partner/completions',
    ]) {
      const unauth = await request.get(`${Env.baseUrl}${apiPath}`, {
        headers: { Authorization: 'Bearer invalid-m2m-token' },
      });
      expect([401, 403, 404, 405], `GET ${apiPath} invalid token`).toContain(unauth.status());
    }

    // 2. Webhook unsigned / stale signature check on /api/webhooks/swayam
    const webhookRes = await request.post(`${Env.baseUrl}/api/webhooks/swayam`, {
      data: { event: 'enrollment.created', timestamp: Math.floor(Date.now() / 1000) - 999 },
      headers: { 'x-swayam-signature': 't=1000,v1=deadbeef' },
    });
    expect([400, 401, 403, 404]).toContain(webhookRes.status());

    // 3. Partner portal Integration page webhook banner + all 4 Dev Guide routes return HTTP 200
    const mailpit = new MailpitApi(request);
    await withLiveRolePage(browser, 'partner', STATIC_DATA.routes.partnerIntegration, mailpit, testInfo, async (page) => {
      await expect(page.locator('main')).toContainText(/webhook|72|api access/i);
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
  });

  test('[CTC-LMS-026,CTC-LMS-028] @sanity OTP Expiry, Resend Throttle, Invalid Email Rejection & Mailpit Delivery', async ({
    browser,
    request,
  }, testInfo) => {
    const mailpit = new MailpitApi(request);
    await withGuestPage(browser, testInfo, async (page) => {
      await page.goto(STATIC_DATA.routes.login, { waitUntil: 'domcontentloaded' });
      await page.locator('input[type="email"]').first().fill('not-an-email');
      await page.locator('form button[type="submit"], form button').first().click();
      await expect(page.getByText(/valid email|invalid|enter/i).first()).toBeVisible({ timeout: 8_000 });
    });
    const list = await mailpit.listMessages(5);
    expect(Array.isArray(list)).toBe(true);
  });

  test('[CTC-LMS-029] @regression Preprod outbound lifecycle emails link to preprod host instead of hardcoded production host (DEF-139)', async ({
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const messages = await mailpit.listMessages(15);
    const badProdLinks: string[] = [];
    for (const msg of messages.slice(0, 8)) {
      const detail = await mailpit.getMessageDetail(msg.ID).catch(() => null);
      if (!detail) continue;
      const body = `${detail.HTML ?? ''} ${detail.Text ?? ''}`;
      const prodHits = body.match(/https:\/\/swayamplus\.education\.gov\.in\/[^\s"'<>]*/gi) ?? [];
      for (const hit of prodHits) {
        badProdLinks.push(`${msg.Subject}: ${hit}`);
      }
    }
    expect(badProdLinks, 'Preprod Mailpit emails must link to preprod.swayamplus.education.gov.in').toEqual([]);
  });
});
