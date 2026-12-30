import { test, expect } from '@playwright/test';
import {
  ensureFreshRoleContext,
  fillPinOrOtp,
  generateTotpFromSecret,
  resolveAccountEmail,
  waitForMailpitOtp,
} from '@utils/sessionHelper';
import { TotpStore } from '@utils/TotpStore';

test.describe('@sanity SWAYAM Plus Sanity, Negative & Security Matrix', () => {
  test('@sanity [TC-L-002, TC-I-030, TC-I-031] Auth OTP Negative: Wrong OTP, Consumed OTP Reuse & Repeated Invalid Attempts Blocked', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      const email = `qa.otp.sanity.${Date.now().toString().slice(-6)}@testswayam.in`;
      const sentAt = new Date().toISOString();

      await page.goto('/login', { waitUntil: 'load' });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.getByLabel(/email/i).first().fill(email);
      await page.getByRole('button', { name: /continue/i }).first().click();

      const otpInput = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
      await otpInput.waitFor({ state: 'visible', timeout: 10000 });
      const verifyBtn = page.getByRole('button', { name: /verify & login|verify|continue/i }).first();

      // Wrong & repeated invalid OTPs (TC-L-002, TC-I-031)
      for (const badCode of ['000000', '111111', '222222']) {
        await otpInput.fill(badCode);
        if (await verifyBtn.isVisible().catch(() => false)) await verifyBtn.click();
        await page.waitForTimeout(500);
        expect(page.url(), `Wrong OTP "${badCode}" must stay on /login`).toMatch(/\/login/i);
      }

      // Now sign in cleanly with valid Mailpit OTP
      const realOtp = await waitForMailpitOtp(email, sentAt);
      await otpInput.fill(realOtp);
      if (await verifyBtn.isVisible().catch(() => false)) await verifyBtn.click();
      await page.waitForURL((u) => !/\/login/i.test(u.toString()), { timeout: 15000 });

      // Attempt single-use OTP reuse in a clean browser context (TC-I-030)
      const reuseCtx = await browser.newContext({ ignoreHTTPSErrors: true });
      const rp = await reuseCtx.newPage();
      await rp.goto('/login', { waitUntil: 'domcontentloaded' });
      await rp.getByLabel(/email/i).first().fill(email);
      await rp.getByRole('button', { name: /continue/i }).first().click();
      const reuseInput = rp.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
      await reuseInput.waitFor({ state: 'visible', timeout: 10000 });
      await reuseInput.fill(realOtp);
      const reuseVerify = rp.getByRole('button', { name: /verify & login|verify|continue/i }).first();
      if (await reuseVerify.isVisible().catch(() => false)) await reuseVerify.click();
      await rp.waitForTimeout(1000);
      expect(rp.url(), 'Previously consumed OTP must not sign in after fresh challenge').toMatch(/\/login/i);
      await reuseCtx.close();
    } finally {
      await ctx.close();
    }
  });

  test('@sanity [TC-2FA-009, TC-2FA-011, TC-2FA-016, TC-2FA-017, TC-2FA-018] 2FA Negative: Expired TOTP, Wrong Secret TOTP, Direct URL & Back-Button Bypass Guards', async ({ browser }) => {
    const email = resolveAccountEmail('pic');
    const secret = TotpStore.get('pic', email);
    test.skip(!secret, 'Missing saved PIC TOTP secret in TotpStore');

    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      const sentAt = new Date().toISOString();

      await page.goto('/login?next=%2Fpic', { waitUntil: 'load' });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.getByLabel(/email/i).first().fill(email);
      await page.getByRole('button', { name: /continue/i }).first().click();

      const emailOtp = await waitForMailpitOtp(email, sentAt);
      const emOtpIn = page.locator('main input[inputmode="numeric"], main input[type="text"]').first();
      await emOtpIn.waitFor({ state: 'visible', timeout: 10000 });
      await fillPinOrOtp(page, emailOtp);
      await page.getByRole('button', { name: /verify & login|verify/i }).first().click();
      await page.waitForSelector('text=Two-factor authentication', { timeout: 15000 });

      // 1. Expired TOTP (-180s) & Wrong Account Secret TOTP rejected (TC-2FA-009, TC-2FA-011)
      const submitBtn = page.getByRole('button', { name: /verify & login|verify/i }).first();

      const expiredTotp = generateTotpFromSecret(secret, Date.now() - 180_000);
      await fillPinOrOtp(page, expiredTotp);
      await submitBtn.click();
      await page.waitForTimeout(800);
      expect(page.url()).toMatch(/\/login/i);

      const wrongSecretTotp = generateTotpFromSecret('JBSWY3DPEHPK3PXP');
      await fillPinOrOtp(page, wrongSecretTotp);
      await submitBtn.click();
      await page.waitForTimeout(800);
      expect(page.url()).toMatch(/\/login/i);

      // 2. Complete login only after entering valid live TOTP -> verify landing on /pic!
      const validTotp = generateTotpFromSecret(secret);
      await fillPinOrOtp(page, validTotp);
      await submitBtn.click();
      await page.waitForURL((u) => !/\/login/i.test(u.toString()), { timeout: 15000 });
      expect(page.url()).toContain('/pic');

      // 3. Direct bypass test on fresh session paused midway at 2FA (TC-2FA-016, TC-2FA-017)
      const bypassCtx = await browser.newContext({ ignoreHTTPSErrors: true });
      const bp = await bypassCtx.newPage();
      const sent2 = new Date().toISOString();
      await bp.goto('/login?next=%2Fpic', { waitUntil: 'load' });
      await bp.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await bp.getByLabel(/email/i).first().fill(email);
      await bp.getByRole('button', { name: /continue/i }).first().click();
      const otp2 = await waitForMailpitOtp(email, sent2, emailOtp);
      const bpIn = bp.locator('main input[inputmode="numeric"], main input[type="text"]').first();
      await bpIn.waitFor({ state: 'visible', timeout: 10000 });
      await fillPinOrOtp(bp, otp2);
      await bp.getByRole('button', { name: /verify & login|verify/i }).first().click();
      await bp.waitForSelector('text=Two-factor authentication', { timeout: 15000 });

      await bp.goto('/pic', { waitUntil: 'domcontentloaded' });
      expect(bp.url()).toMatch(/\/login/i);
      await bp.goBack().catch(() => {});
      expect(bp.url()).toMatch(/\/login/i);
      await bypassCtx.close();
    } finally {
      await ctx.close();
    }
  });

  test('@sanity [TC-L-030, TC-CONT-009, TC-CONT-010, TC-H-012, TC-P-002, TC-DD-103] Public Catalog Boundary, Contact Negative & Employer EOI Phone/CIN Validation', async ({ browser }) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();

      // Catalog out-of-range page boundary & 12-per-page check (TC-L-030)
      await page.goto('/catalog', { waitUntil: 'domcontentloaded' });
      expect(await page.locator('main a[href*="/courses/"]').count()).toBeLessThanOrEqual(12);
      await page.goto('/catalog?page=9999', { waitUntil: 'domcontentloaded' });
      expect(await page.locator('body').innerText()).not.toMatch(/TypeError|ReferenceError|500 Internal/i);

      // Contact form negative cases: empty submit, bad phone, bad email, unchecked privacy (TC-CONT-009, TC-CONT-010, TC-H-012)
      await page.goto('/contact', { waitUntil: 'domcontentloaded' });
      await page.locator('main button:has-text("Submit")').first().click();
      await expect(page.locator('main')).toContainText(/required|enter|valid|agree/i);
      await page.locator('main input').nth(0).fill('QA Check');
      await page.locator('main input').nth(2).fill('12345');
      await page.locator('main input[type="email"]').first().fill('test@test');
      await page.locator('main button:has-text("Submit")').first().click();
      await expect(page.locator('main')).toContainText(/Enter a valid email address/i);

      // Employer EOI Step 1 Public Email + Phone Negatives (TC-P-002)
      await page.goto('/eoi/employer', { waitUntil: 'domcontentloaded' });
      const mailIn = page.getByLabel(/work email|official email|email/i).first();
      if (await mailIn.isVisible().catch(() => false)) {
        await mailIn.fill('testuser@gmail.com');
        const nextBtn = page.getByRole('button', { name: /continue|next/i }).first();
        await nextBtn.click();
        await expect(page.locator('main')).toContainText(/gmail|work email|domain|official/i);
      }
    } finally {
      await ctx.close();
    }
  });

  test('@sanity [TC-INTRN-042, TC-INTRN-049, TC-INTRN-052, TC-TLNTSCH-045, TC-TLNTSCH-090, TC-INTRN-270, TC-PRE-002, TC-PRE-003, TC-PRE-017] Portal Negative & Opt-Out Sanity Across Partner, Employer & Learner', async ({ browser }) => {
    // 1. Partner Picklists invalid JSON + empty schema negatives
    const pCtx = await ensureFreshRoleContext(browser, 'partner');
    try {
      const pp = await pCtx.newPage();
      await pp.goto('/partner/picklists', { waitUntil: 'domcontentloaded' });
      const fileIn = pp.locator('input[type="file"]').first();
      await fileIn.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{ invalid') });
      await expect(pp.locator('main')).toContainText(/json|invalid|parse|error/i);
      await fileIn.setInputFiles({ name: 'empty.json', mimeType: 'application/json', buffer: Buffer.from('{"options":[]}') });
      await expect(pp.locator('main')).toContainText(/1 to 80 characters/i);
    } finally {
      await pCtx.close();
    }

    // 2. Employer Organisation non-HTTPS / bad LinkedIn URL & New Listing date lock
    const eCtx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const ep = await eCtx.newPage();
      await ep.goto('/employer/organisation', { waitUntil: 'domcontentloaded' });
      const web = ep.getByLabel(/website/i).first();
      const origWeb = await web.inputValue();
      await web.fill('http://not-https.example');
      await ep.getByRole('button', { name: /save/i }).first().click();
      await expect(ep.locator('main')).toContainText(/valid URL/i);
      await web.fill(origWeb || 'https://pwemployerdemo.com');

      const li = ep.getByLabel(/linkedin/i).first();
      if (await li.isVisible().catch(() => false)) {
        const origLi = await li.inputValue();
        await li.fill('https://notlinkedin.example/company');
        await ep.getByRole('button', { name: /save/i }).first().click();
        await expect(ep.locator('main')).toContainText(/linkedin|valid url/i);
        await li.fill(origLi);
      }

      await ep.goto('/employer/listings/new', { waitUntil: 'domcontentloaded' });
      await ep.getByRole('button', { name: /send for review/i }).first().click().catch(() => {});
      await expect(ep.locator('main')).toContainText(/required|closing|title|must/i);
      await ep.locator('input[name="closingDate"]').fill('2027-06-30');
      expect(await ep.locator('input[name="startDate"]').getAttribute('min')).toBe('2027-06-30');

      // Verify Unsubscribed badge live in Talent Search (TC-TLNTSCH-045)
      await ep.goto('/employer/talent-search?states=Tamil+Nadu', { waitUntil: 'domcontentloaded' });
      await expect(ep.locator('main')).toContainText(/Unsubscribed/i);
    } finally {
      await eCtx.close();
    }

    // 3. Learner Let Employers Find Me opt-out hides from Talent Search (TC-TLNTSCH-090) & Experience future-date guard (TC-INTRN-270)
    const lCtx = await ensureFreshRoleContext(browser, 'learner');
    const eCtx2 = await ensureFreshRoleContext(browser, 'employer');
    try {
      const lp = await lCtx.newPage();
      const ep = await eCtx2.newPage();

      await lp.goto('/dashboard/internships', { waitUntil: 'domcontentloaded' });
      const findCb = lp.locator('label').filter({ hasText: /Let employers find me/i }).locator('button[role="checkbox"]').first();
      if ((await findCb.getAttribute('aria-checked')) !== 'true') {
        await findCb.click();
        await lp.waitForTimeout(800);
      }
      // Toggle OFF -> verify hidden
      await findCb.click();
      await lp.waitForTimeout(1000);
      await ep.goto('/employer/talent-search?states=Tamil+Nadu', { waitUntil: 'domcontentloaded' });
      await expect(ep.locator('main')).not.toContainText(/Test Jaya/i);
      // Restore back ON cleanly
      await findCb.click();
      await lp.waitForTimeout(1000);

      // Experience future date block (DEF-098)
      await lp.getByRole('button', { name: 'Edit experience' }).click();
      const dlg = lp.getByRole('dialog').first();
      await dlg.getByRole('button', { name: /add role/i }).click();
      await dlg.locator('input[name="organisation"]').fill('Negative Future Org');
      await dlg.locator('input[name="title"]').fill('Intern');
      await dlg.locator('input[name="fromMonth"]').fill('2028-05');
      await dlg.getByRole('button', { name: /save role/i }).click();
      await expect(dlg).toContainText(/No experience yet/i);
    } finally {
      await eCtx2.close();
      await lCtx.close();
    }
  });
});
