import { expect, type Page } from '@playwright/test';
import type { UserRole } from '@models/types';
import type { MailpitApi } from '@api/MailpitApi';
import { STATIC_DATA } from '@data/staticData';
import { resolveTotpCode } from '@utils/TotpUtil';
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
    mailpit: MailpitApi
  ): Promise<void> {
    await this.open();
    const requestedAt = new Date().toISOString();
    await this.submitEmail(email);

    // Wait for OTP verification screen
    await expect(
      this.page.getByText(/code|otp|verify|check your email/i).first()
    ).toBeVisible();

    const otp = await mailpit.waitForOtp(email, requestedAt);
    await this.enterSixDigitCode(otp);

    const verifyBtn = this.page.getByRole('button', { name: /verify|continue|sign in|login|submit/i }).first();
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
        // First-time mandatory 2FA setup requires user intervention on QR code
        const totpCode = await resolveTotpCode(role, email);
        await this.enterSixDigitCode(totpCode);
        await this.page.getByRole('button', { name: /turn on|enable|verify/i }).first().click();
      } else {
        const totpCode = await resolveTotpCode(role, email);
        await this.enterSixDigitCode(totpCode);
        await this.page.getByRole('button', { name: /verify|login|sign in|continue/i }).first().click();
      }
    }

    await expect(this.page).not.toHaveURL(/\/login/i, { timeout: 20_000 });
  }
}
