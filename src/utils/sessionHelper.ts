import fs from 'node:fs';
import path from 'node:path';
import * as OTPAuth from 'otpauth';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { AccountStore } from '@utils/AccountStore';
import { TotpStore } from '@utils/TotpStore';
import { RunState } from '@utils/RunState';
import { extractRecoveryCodesFromPage } from '@utils/TotpUtil';
import type { UserRole } from '@models/types';

const BASE_URL = (process.env.BASE_URL || 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');
const MAILPIT_URL = (process.env.MAILPIT_URL || `${BASE_URL}/mailpit`).replace(/\/+$/, '');
const AUTH_DIR = path.resolve(process.cwd(), 'playwright/.auth');

function mailpitAuthHeader(): string {
  const user = process.env.MAILPIT_USER || '';
  const pass = process.env.MAILPIT_PASSWORD || '';
  return user && pass ? 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') : '';
}

export function authFilePath(role: UserRole): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

export function roleLandingPath(role: UserRole): string {
  switch (role) {
    case 'admin': return '/admin';
    case 'partner': return '/partner/courses';
    case 'employer': return '/employer/listings';
    case 'pic': return '/pic';
    case 'nodal': return '/agency';
    default: return '/dashboard';
  }
}

export function resolveAccountEmail(role: UserRole): string {
  const cache = AccountStore.load();
  if (role === 'partner') return cache.partner?.email || process.env.STATIC_PARTNER_EMAIL || '';
  if (role === 'employer') return cache.employer?.email || process.env.STATIC_EMPLOYER_EMAIL || '';
  if (role === 'learner') return cache.learner?.email || process.env.STATIC_LEARNER_EMAIL || '';
  if (role === 'pic') return cache.pic?.email || process.env.STATIC_PIC_EMAIL || '';
  if (role === 'nodal') return 'test.nodal.815484@testswayam.edu.in';
  if (role === 'admin') return process.env.STATIC_ADMIN_EMAIL || '';
  return '';
}

export async function waitForMailpitOtp(email: string, afterIso: string, excludeCode?: string): Promise<string> {
  const afterMs = Date.parse(afterIso) - 5000;
  const auth = mailpitAuthHeader();
  const headers: Record<string, string> = auth ? { Authorization: auth } : {};

  for (let i = 0; i < 30; i++) {
    const resp = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`, { headers });
    if (resp.ok) {
      const json = (await resp.json()) as {
        messages?: Array<{ ID: string; Subject?: string; Created: string; To?: Array<{ Address?: string }> }>;
      };
      const matches = (json.messages || [])
        .filter(
          (m) =>
            m.To?.some((t) => t.Address?.toLowerCase() === email.toLowerCase()) &&
            Date.parse(m.Created) >= afterMs
        )
        .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created));

      for (const msg of matches) {
        const dr = await fetch(`${MAILPIT_URL}/api/v1/message/${encodeURIComponent(msg.ID)}`, { headers });
        if (!dr.ok) continue;
        const d = (await dr.json()) as { Text?: string; HTML?: string };
        const txt = `${d.Text || ''}\n${(d.HTML || '').replace(/<[^>]+>/g, ' ')}`;
        const codeMatch = txt.match(/\b(\d{6})\b/);
        if (codeMatch && codeMatch[1] !== excludeCode) {
          return codeMatch[1];
        }
      }
    }
    await new Promise((res) => setTimeout(res, 1200));
  }
  throw new Error(`Timed out waiting for Mailpit OTP for ${email}`);
}

export function generateTotpFromSecret(base32Secret: string, timestampMs?: number): string {
  const totp = new OTPAuth.TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(base32Secret.replace(/\s+/g, '')),
  });
  return totp.generate(timestampMs ? { timestamp: timestampMs } : undefined);
}

export async function tryReuseActiveRoleContext(browser: Browser, role: UserRole): Promise<BrowserContext | null> {
  const fp = authFilePath(role);
  if (!fs.existsSync(fp)) return null;
  const ctx = await browser.newContext({
    storageState: fp,
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const p = await ctx.newPage();
  await p.goto(roleLandingPath(role), { waitUntil: 'domcontentloaded' });
  await p.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  const isStale = /\/login/i.test(p.url());
  await p.close();
  if (isStale) {
    await ctx.close();
    return null;
  }
  return ctx;
}

/**
 * Verifies if the saved session is still live; if expired (&stale=1), re-authenticates
 * cleanly via Mailpit OTP + stored Base32 TOTP secret and updates playwright/.auth/<role>.json.
 */
export async function ensureFreshRoleContext(browser: Browser, role: UserRole): Promise<BrowserContext> {
  const fp = authFilePath(role);
  const landing = roleLandingPath(role);
  const hasFile = fs.existsSync(fp);

  const ctx = await browser.newContext({
    ...(hasFile ? { storageState: fp } : {}),
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });

  const page = await ctx.newPage();
  await page.goto(landing, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});

  if (!/\/login/i.test(page.url())) {
    await page.close();
    return ctx;
  }

  // Session expired or missing
  if (role === 'admin' && !process.env.TOTP_SECRET_ADMIN) {
    await ctx.close();
    throw new Error('Admin session expired and TOTP_SECRET_ADMIN is unset. Run `npm run auth:admin`.');
  }

  const email = resolveAccountEmail(role);
  if (!email) {
    await ctx.close();
    throw new Error(`No cached/static email found for role "${role}".`);
  }

  await performOtpAndTotpLogin(page, role, email, landing);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  await ctx.storageState({ path: fp });
  await page.close();
  return ctx;
}

export async function fillPinOrOtp(page: Page, code: string): Promise<void> {
  const digits = code.trim();
  const acInput = page.locator('main input[autocomplete="one-time-code"]').first();
  if (await acInput.isVisible().catch(() => false)) {
    await acInput.click();
    await acInput.fill('');
    await acInput.pressSequentially(digits, { delay: 25 });
    return;
  }
  const numericInputs = page.locator('main input[inputmode="numeric"], main input[type="text"]');
  const count = await numericInputs.count();
  if (count >= 6) {
    for (let i = 0; i < 6; i++) {
      await numericInputs.nth(i).fill(digits[i] || '');
    }
  } else {
    await numericInputs.first().fill(digits);
  }
}

export async function performOtpAndTotpLogin(
  page: Page,
  role: UserRole,
  email: string,
  nextPath = '/'
): Promise<void> {
  const nowIso = new Date().toISOString();
  await page.goto(`/login?next=${encodeURIComponent(nextPath)}`, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  const emailInput = page.getByLabel(/email/i).first();
  await emailInput.waitFor({ state: 'visible', timeout: 10000 });
  await emailInput.fill(email);
  const contBtn = page.getByRole('button', { name: /^(?:continue|next|send code|send otp)$/i }).first();
  await contBtn.click();

  const otpWait = page
    .locator('main input[autocomplete="one-time-code"], main input[name*="otp" i], main input[inputmode="numeric"], main input[type="text"]')
    .first();
  // Retry only if Continue is still enabled (React hydration wasn't attached on first click);
  // never click while button says "Sending..." and is disabled.
  const visibleFirstTry = await otpWait.isVisible().catch(() => false);
  if (!visibleFirstTry) {
    await otpWait.waitFor({ state: 'visible', timeout: 6000 }).catch(async () => {
      if ((await contBtn.isVisible().catch(() => false)) && (await contBtn.isEnabled().catch(() => false))) {
        await emailInput.fill(email);
        await contBtn.click();
      }
      await otpWait.waitFor({ state: 'visible', timeout: 15000 });
    });
  }

  const otp = await waitForMailpitOtp(email, nowIso);
  await fillPinOrOtp(page, otp);

  const verifyBtn = page.getByRole('button', { name: /verify & login|verify|continue|sign in|submit/i }).first();
  if (await verifyBtn.isVisible().catch(() => false)) {
    await verifyBtn.click();
  }

  // Handle optional or mandatory 2FA TOTP step
  await page
    .waitForFunction(
      () =>
        !/\/login/i.test(window.location.pathname) ||
        /EMAIL CODE VERIFIED|Two-factor authentication|Set up two-factor/i.test(document.body.innerText),
      { timeout: 15000 }
    )
    .catch(() => {});

  if (/\/login/i.test(page.url())) {
    const body = await page.locator('main').innerText().catch(() => '');
    const setupMatch = body.match(/Enter this key manually\s+([A-Z2-7]{16,})/i);
    let secret = setupMatch?.[1]?.trim() || TotpStore.get(role, email);
    if (role === 'admin' && process.env.TOTP_SECRET_ADMIN) {
      secret = process.env.TOTP_SECRET_ADMIN;
    }
    if (setupMatch && secret) {
      TotpStore.save(role, email, secret);
    }
    if (secret && /two-factor|6-digit|authenticator/i.test(body)) {
      await fillPinOrOtp(page, generateTotpFromSecret(secret));
      const submitTotp = page
        .getByRole('button', { name: /turn on|verify & login|verify|continue|sign in|enable/i })
        .first();
      await submitTotp.click();
      const cont = page.getByRole('button', { name: /i've saved them|saved them|continue|done|saved|proceed/i }).first();
      await Promise.race([
        page.waitForURL((u) => !/\/login/i.test(u.toString()), { timeout: 6_000 }),
        cont.waitFor({ state: 'visible', timeout: 6_000 }),
      ]).catch(() => {});
      if (/\/login/i.test(page.url()) && (await cont.isVisible().catch(() => false))) {
        const recoveryCodes = await extractRecoveryCodesFromPage(page);
        if (recoveryCodes.length > 0) {
          RunState.recordRecoveryCodes(role, email, recoveryCodes);
        }
        await cont.click();
      }
    }
  }

  await page.waitForURL((u) => !/\/login/i.test(u.toString()), { timeout: 20000 });
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
}
