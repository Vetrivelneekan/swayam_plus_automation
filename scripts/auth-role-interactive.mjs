import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { chromium } from '@playwright/test';
import * as OTPAuth from 'otpauth';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const role = (process.argv[2] ?? 'admin').toLowerCase();
const baseUrl = (process.env.BASE_URL ?? 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');
const mailpitUrl = (process.env.MAILPIT_URL ?? `${baseUrl}/mailpit`).replace(/\/+$/, '');
const mailpitUser = (process.env.MAILPIT_USER ?? '').trim();
const mailpitPass = (process.env.MAILPIT_PASSWORD ?? '').trim();

const emailMap = {
  learner: process.env.STATIC_LEARNER_EMAIL,
  partner: process.env.STATIC_PARTNER_EMAIL,
  nodal: process.env.STATIC_NODAL_EMAIL,
  pic: process.env.STATIC_PIC_EMAIL,
  employer: process.env.STATIC_EMPLOYER_EMAIL,
  admin: process.env.STATIC_ADMIN_EMAIL,
};

const secretMap = {
  learner: process.env.TOTP_SECRET_LEARNER,
  partner: process.env.TOTP_SECRET_PARTNER,
  nodal: process.env.TOTP_SECRET_NODAL,
  pic: process.env.TOTP_SECRET_PIC,
  employer: process.env.TOTP_SECRET_EMPLOYER,
  admin: process.env.TOTP_SECRET_ADMIN,
};

const email = (emailMap[role] ?? '').trim();
if (!email) {
  console.error(`Missing STATIC_${role.toUpperCase()}_EMAIL in .env`);
  process.exit(1);
}
if (!mailpitUser || !mailpitPass) {
  console.error('Missing MAILPIT_USER / MAILPIT_PASSWORD in .env');
  process.exit(1);
}

const authHeader = `Basic ${Buffer.from(`${mailpitUser}:${mailpitPass}`, 'utf8').toString('base64')}`;
const totpFile = path.resolve(process.cwd(), 'reports', `.totp-${role}.txt`);
const outFile = path.resolve(process.cwd(), 'playwright', '.auth', `${role}.json`);

async function listMailpitMessages() {
  const res = await fetch(`${mailpitUrl}/api/v1/messages?limit=40`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) {
    throw new Error(`Mailpit message list failed with HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data.messages)) {
    throw new Error('Mailpit message list response did not contain a messages array');
  }
  return data.messages;
}

async function waitForMailpitOtp(recipient, knownMessageIds) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const matches = (await listMailpitMessages())
      .filter(
        (m) =>
          !knownMessageIds.has(m.ID) &&
          m.To?.some(
            (t) => t.Address?.trim().toLowerCase() === recipient.trim().toLowerCase()
          )
      )
      .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created));
    for (const match of matches.slice(0, 5)) {
      const dRes = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(match.ID)}`, {
        headers: { Authorization: authHeader },
      });
      if (dRes.status === 404) continue;
      if (!dRes.ok) {
        throw new Error(`Mailpit message detail failed with HTTP ${dRes.status}`);
      }
      const detail = await dRes.json();
      const text = `${detail.Text ?? ''}\n${(detail.HTML ?? '').replace(/<[^>]+>/g, ' ')}`;
      const otp = text.match(/\b(\d{6})\b/);
      if (otp) return otp[1];
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Timed out waiting for Mailpit OTP');
}

async function enterSixDigits(page, code) {
  const boxes = page.locator('input[maxlength="1"], input[inputmode="numeric"]');
  if ((await boxes.count()) >= 6) {
    for (let i = 0; i < 6; i++) {
      await boxes.nth(i).fill(code[i]);
    }
    return;
  }
  const combined = page
    .getByRole('textbox', { name: /code|otp/i })
    .or(page.locator('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="code" i]'))
    .first();
  await combined.fill(code);
}

async function waitForTotpInputFile(page) {
  if (fs.existsSync(totpFile)) fs.unlinkSync(totpFile);
  fs.mkdirSync(path.dirname(totpFile), { recursive: true });
  console.log(`READY_FOR_TOTP:${role}`);
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (!/\/login/i.test(page.url())) {
      return null;
    }
    if (fs.existsSync(totpFile)) {
      const code = fs.readFileSync(totpFile, 'utf8').trim();
      fs.unlinkSync(totpFile);
      if (/^\d{6}$/.test(code)) return code;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${totpFile} or manual login`);
}

async function main() {
  const browser = await chromium.launch({
    headless: false,
    args: ['--start-maximized'],
    ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
  });
  try {
    const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();

    await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
    const emailBox = page.getByRole('textbox', { name: /email/i }).or(page.locator('input[type="email"]')).first();
    await emailBox.waitFor({ state: 'visible', timeout: 15_000 });

    await emailBox.fill(email);
    const knownMessageIds = new Set((await listMailpitMessages()).map((message) => message.ID));
    await page.getByRole('button', { name: /continue|send code|send otp|proceed|next/i }).first().click();

    await page.getByText(/code|otp|verify|check your email/i).first().waitFor({ state: 'visible', timeout: 15_000 });
    const emailOtp = await waitForMailpitOtp(email, knownMessageIds);
    console.log(`EMAIL_OTP_VERIFIED:${role}`);
    await enterSixDigits(page, emailOtp);

    const verifyBtn = page.getByRole('button', { name: /verify|continue|sign in|login|submit/i }).first();
    if (await verifyBtn.isVisible().catch(() => false)) {
      await verifyBtn.click();
    }

    const totpHeading = page.getByText(/two-factor|authenticator app|2fa/i).first();
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (!/\/login/i.test(page.url())) break;
      if (await totpHeading.isVisible().catch(() => false)) break;
      await new Promise((r) => setTimeout(r, 300));
    }

    if (/\/login/i.test(page.url()) && (await totpHeading.isVisible().catch(() => false))) {
      let totpCode = '';
      const secret = (secretMap[role] ?? '').replace(/\s+/g, '');
      if (secret) {
        totpCode = new OTPAuth.TOTP({
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
          secret: OTPAuth.Secret.fromBase32(secret),
        }).generate();
      } else {
        totpCode = await waitForTotpInputFile(page);
      }
      if (totpCode) {
        await enterSixDigits(page, totpCode);
        const submitTotp = page.getByRole('button', { name: /turn on|enable|verify|login|sign in|continue/i }).first();
        await submitTotp.click();
      }
    }

    await page.waitForURL((url) => !/\/login/i.test(url.pathname), { timeout: 20_000 });
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    await context.storageState({ path: outFile });
    console.log(`AUTH_SAVED:${outFile}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
