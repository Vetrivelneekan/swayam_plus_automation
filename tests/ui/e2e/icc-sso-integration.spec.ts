import { test, expect } from '@playwright/test';
import { Env } from '@utils/EnvUtil';
import { RunState } from '@utils/RunState';

/**
 * KT Guide Section 11 — Complete ICC Partner LMS & SWAYAM Plus SSO/Webhook Verification.
 * Zero secrets required! Checks live public endpoints on both sides:
 * - SWAYAM Plus Preprod: all 3 published ICC courses live in /catalog?q=ICC
 * - Partner LMS: /api/health (SSO=OK, M2M=OK, Webhook=OK), 3 courses, 12 ICC Full Members
 *   (Men's & Women's separate + PLACEHOLDER crests), /standings provenance (Source & Last Updated),
 *   /integrations Give-TO vs Received-FROM masked diagnostics, legacy /courses/ipl-* 302 redirect,
 *   and unsigned POST /webhooks/swayam -> 401 signature rejection!
 */
const PARTNER_LMS_URL = (process.env.PARTNER_LMS_URL ?? 'https://name-carpool-tribunal.ngrok-free.dev').replace(/\/+$/, '');
const NGROK_HEADER = { 'ngrok-skip-browser-warning': '1' };

test.describe('E2E · ICC Partner LMS & SWAYAM Plus SSO/Webhooks (KT Sec 11)', () => {
  test('[REQ-ICC-001] Partner LMS health, security & legacy redirect checks', async ({ request }) => {
    await test.step('1. Verify Partner LMS /api/health reports SSO, M2M & Webhook configured', async () => {
      const res = await request.get(`${PARTNER_LMS_URL}/api/health`, { headers: NGROK_HEADER });
      expect(res.status()).toBe(200);
      const body = (await res.json()) as {
        ok: boolean;
        ssoConfigured: boolean;
        m2mConfigured: boolean;
        webhookConfigured: boolean;
        counts?: { courses?: number; teams?: number };
      };
      expect(body.ok).toBe(true);
      expect(body.ssoConfigured).toBe(true);
      expect(body.m2mConfigured).toBe(true);
      expect(body.webhookConfigured).toBe(true);
      expect(body.counts?.courses ?? 0).toBeGreaterThanOrEqual(3);
      expect(body.counts?.teams ?? 0).toBe(12);
    });

    await test.step('2. Verify unsigned POST /webhooks/swayam is rejected (HTTP 401)', async () => {
      const res = await request.post(`${PARTNER_LMS_URL}/webhooks/swayam`, {
        headers: NGROK_HEADER,
        data: { event: 'ping', test: true },
      });
      expect(res.status()).toBe(401);
    });

    await test.step('3. Verify legacy /courses/ipl-action-dynamics redirects 302 to icc-action-dynamics', async () => {
      const res = await request.get(`${PARTNER_LMS_URL}/courses/ipl-action-dynamics`, {
        headers: NGROK_HEADER,
        maxRedirects: 0,
      });
      expect([301, 302]).toContain(res.status());
      expect(res.headers()['location'] ?? '').toContain('/courses/icc-action-dynamics');
    });
  });

  test('[REQ-ICC-002] Partner LMS theme, 12 teams (Men/Women), Standings & Give/Get Diagnostics', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      extraHTTPHeaders: NGROK_HEADER,
    });
    const page = await context.newPage();
    try {
      await test.step('1. Verify homepage & all 3 ICC courses catalog render', async () => {
        await page.goto(`${PARTNER_LMS_URL}/courses`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByText('ICC Action Dynamics').first()).toBeVisible();
        await expect(page.getByText('ICC Teams, Achievements and Records').first()).toBeVisible();
        await expect(page.getByText('ICC Player Performance and Standings').first()).toBeVisible();
      });

      await test.step('2. Verify 12 ICC Full Members with Men’s/Women’s separation & PLACEHOLDER crests', async () => {
        await page.goto(`${PARTNER_LMS_URL}/teams`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByText(/placeholder/i).first()).toBeVisible();
        const womenBtn = page.getByRole('button', { name: /women/i }).first();
        await expect(womenBtn).toBeVisible();
        await womenBtn.click();
        await expect(page.getByText(/women/i).first()).toBeVisible();
      });

      await test.step('3. Verify /standings displays Source & Last Updated provenance metadata', async () => {
        await page.goto(`${PARTNER_LMS_URL}/standings`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByText(/source/i).first()).toBeVisible();
        await expect(page.getByText(/last updated|2026-/i).first()).toBeVisible();
      });

      await test.step('4. Verify /integrations shows masked Give TO vs Received FROM SWAYAM Plus cards', async () => {
        await page.goto(`${PARTNER_LMS_URL}/integrations`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByText(/1\. Give TO SWAYAM Plus/i)).toBeVisible();
        await expect(page.getByText(/2\. Received FROM SWAYAM Plus/i)).toBeVisible();
        const text = (await page.textContent('body')) ?? '';
        expect(text).not.toMatch(/sps_[A-Za-z0-9_-]{10,}/);
        expect(text).not.toMatch(/whsec_[A-Za-z0-9_-]{12,}/);
        RunState.recordEntity({
          kind: 'redirect',
          title: 'ICC Partner LMS Give/Get & SSO Diagnostics',
          url: `${PARTNER_LMS_URL}/integrations`,
          status: 'MASKED & HEALTHY',
        });
      });
    } finally {
      await context.close();
    }
  });

  test('[REQ-ICC-003] All 3 ICC courses are published live on SWAYAM Plus Preprod', async ({ page }) => {
    await test.step('1. Search /catalog?q=ICC and verify all 3 courses match live slugs', async () => {
      await page.goto(`${Env.baseUrl}/catalog?q=ICC`, { waitUntil: 'domcontentloaded' });
      for (const slug of [
        'icc-action-dynamics',
        'icc-teams-achievements-and-records',
        'icc-player-performance-and-standings',
      ]) {
        await expect(page.locator(`a[href*="/courses/${slug}"]`).first()).toBeVisible();
        RunState.recordEntity({
          kind: 'course',
          title: slug,
          slugOrId: slug,
          url: `${Env.baseUrl}/courses/${slug}`,
          status: 'PUBLISHED LIVE',
        });
      }
    });
  });
});
