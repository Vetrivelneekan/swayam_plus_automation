import { expect, type Page } from '@playwright/test';
import * as OTPAuth from 'otpauth';
import type { UserRole } from '@models/types';
import type { MailpitApi } from '@api/MailpitApi';
import { STATIC_DATA } from '@data/staticData';
import { extractRecoveryCodesFromPage, resolveTotpCode } from '@utils/TotpUtil';
import { TotpStore } from '@utils/TotpStore';
import { RunState } from '@utils/RunState';
import { BasePage } from './BasePage';
 
/**
 * Unified /login page handling passwordless email OTP sign-in, automatic Learner sign-up,
 * and optional/mandatory TOTP 2FA verification (via CI env secret OR interactive prompt).
 */
export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }
 
  async open(): Promise<void> {
    await this.goto(STATIC_DATA.routes.login);
    await expect(this.emailInput()).toBeVisible();
  }
 
  emailInput() {
    return this.page.getByRole('textbox', { name: /email/i }).or(this.page.locator('input[type="email"]')).first();
  }
 
  async submitEmail(email: string): Promise<void> {
    await this.emailInput().fill(email);
    await this.page.getByRole('button', { name: /continue|send code|send otp|proceed|next/i }).first().click();
  }
 
  async expectInvalidEmailValidation(): Promise<void> {
    const input = this.emailInput();
    const isInvalid = await input.evaluate((el: HTMLInputElement) => !el.checkValidity());
    const hasErrorText = await this.page
      .getByText(/valid email|invalid email|enter.*email|required/i)
      .first()
      .isVisible()
      .catch(() => false);
    expect(isInvalid || hasErrorText, 'Expected email validation error to trigger').toBe(true);
  }
 
  async enterSixDigitCode(code: string): Promise<void> {
    const singleBoxes = this.page.locator('input[maxlength="1"], input[inputmode="numeric"]');
    const count = await singleBoxes.count();
 
    if (count >= 6) {
      for (let i = 0; i < 6; i++) {
        await singleBoxes.nth(i).fill(code[i]);
      }
      return;
    }
 
    const combined = this.page
      .getByRole('textbox', { name: /code|otp/i })
      .or(this.page.locator('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="code" i]'))
      .first();
    await combined.fill(code);
  }
 
  async completeLoginWithMailpit(
    email: string,
    role: UserRole,
    mailpit: MailpitApi,
    opts: { navigateToLogin?: boolean } = {}
  ): Promise<void> {
    if (opts.navigateToLogin ?? true) {
      await this.open();
    } else {
      await expect(this.emailInput()).toBeVisible({ timeout: 15_000 });
    }
    const requestedAt = new Date().toISOString();
    await this.submitEmail(email);
 
    // Wait for OTP verification screen
    await expect(
      this.page.getByText(/code|otp|verify|check your email/i).first()
    ).toBeVisible();
 
    const otp = await mailpit.waitForOtp(email, requestedAt);
    await this.enterSixDigitCode(otp);
 
    const verifyBtn = this.page
      .getByRole('button', { name: /verify & login|verify and login|verify|continue|submit/i })
      .or(this.page.locator('form button[type="submit"]'))
      .last();
    if (await verifyBtn.isVisible().catch(() => false)) {
      await verifyBtn.click();
    }
 
    // Handle mandatory or enabled TOTP 2FA screen cleanly
    const totpHeading = this.page.getByText(/two-factor|authenticator app|2fa/i).first();
    const landedOnApp = () => !/\/login/i.test(this.page.url());
 
    await expect
      .poll(
        async () => landedOnApp() || (await totpHeading.isVisible().catch(() => false)),
        { timeout: 20_000, intervals: [500, 1000] }
      )
      .toBe(true);
 
    if (!landedOnApp() && (await totpHeading.isVisible().catch(() => false))) {
      const setupQr = this.page.getByText(/scan.*qr|turn on 2fa|set up/i).first();
      if (await setupQr.isVisible().catch(() => false)) {
        const revealKeyBtn = this.page.getByRole('button', { name: /can't scan|manual|show key|enter key|set up authenticator/i }).first();
        if (await revealKeyBtn.isVisible().catch(() => false)) {
          await revealKeyBtn.click().catch(() => {});
        }
        const extracted = await this.tryGenerateTotpFromSetupPage();
        if (extracted) {
          TotpStore.save(role, email, extracted.secret);
        }
        const totpCode = extracted?.code ?? (await resolveTotpCode(role, email));
        await this.enterSixDigitCode(totpCode);
        await this.page.getByRole('button', { name: /turn on|enable|verify/i }).first().click();
        const recoveryBtn = this.page
          .getByRole('button', { name: /i've saved them|saved them.*continue/i })
          .first();
        if (await recoveryBtn.isVisible({ timeout: 8_000 }).catch(() => false)) {
          const recoveryCodes = await extractRecoveryCodesFromPage(this.page);
          if (recoveryCodes.length > 0) {
            RunState.recordRecoveryCodes(role, email, recoveryCodes);
          }
          await recoveryBtn.click();
        }
      } else {
        const storedSecret = TotpStore.get(role, email);
        const totpCode = storedSecret
          ? new OTPAuth.TOTP({
              algorithm: 'SHA1',
              digits: 6,
              period: 30,
              secret: OTPAuth.Secret.fromBase32(storedSecret.toUpperCase()),
            }).generate()
          : await resolveTotpCode(role, email);
        await this.enterSixDigitCode(totpCode);
        await this.page
          .locator('button[type="submit"]')
          .filter({ hasText: /verify|turn on|enable|login/i })
          .or(this.page.getByRole('button', { name: /verify & login|turn on 2fa/i }))
          .last()
          .click();
      }
    }
 
    await expect(this.page).not.toHaveURL(/\/login/i, { timeout: 20_000 });
  }
 
  /** Attempts to read a visible Base32 setup key / otpauth URI during first-time 2FA setup. */
  private async tryGenerateTotpFromSetupPage(): Promise<{ code: string; secret: string } | null> {
    await this.page.locator('main code, code').first().waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {});
    const codeEls = await this.page.locator('main code, code').allInnerTexts().catch(() => []);
    const codeMatch = codeEls.map((s) => s.replace(/\s+/g, '')).find((s) => /^[A-Z2-7]{16,64}$/i.test(s));
    const html = await this.page.content();
    const otpauthMatch = html.match(/otpauth:\/\/totp\/[^"'<\s]+secret=([A-Z2-7]{16,})/i);
    const bodyText = (await this.page.textContent('body')) ?? '';
    const keyMatch = codeMatch ?? otpauthMatch?.[1] ?? bodyText.match(/\b([A-Z2-7]{16,64})\b/)?.[1];
    if (!keyMatch) return null;
    try {
      const secret = keyMatch.toUpperCase();
      const totp = new OTPAuth.TOTP({
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
      return { code: totp.generate(), secret };
    } catch {
      return null;
    }
  }
}