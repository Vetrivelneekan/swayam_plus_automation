import { expect, type Locator, type Page } from '@playwright/test';
import { Header } from '@components/common/Header';
import { Footer } from '@components/common/Footer';
import { Env } from '@utils/EnvUtil';

/**
 * Base Page Object containing genuinely common page interactions:
 * - Header & Footer composition
 * - Radix combobox / switch / ARIA <dialog> helpers (zero hidden <select> traps)
 * - Cache/ISR poll helper after publishing courses or listings
 * - Avoids waitForTimeout() in favor of condition-based Playwright waits.
 */
export class BasePage {
  readonly header: Header;
  readonly footer: Footer;

  constructor(protected readonly page: Page) {
    this.header = new Header(page);
    this.footer = new Footer(page);
  }

  async goto(route: string): Promise<void> {
    await this.page.goto(route, { waitUntil: 'domcontentloaded' });
  }

  async expectHeading(name: string | RegExp): Promise<void> {
    await expect(this.page.getByRole('heading', { name }).first()).toBeVisible();
  }

  /** Selects an option inside a visible Radix [role="combobox"] popover. */
  async selectComboboxOption(trigger: Locator, optionText: string | RegExp): Promise<void> {
    await trigger.click();
    const listbox = this.page.getByRole('listbox').or(this.page.locator('[role="listbox"]'));
    await expect(listbox.first()).toBeVisible();
    await this.page.getByRole('option', { name: optionText }).first().click();
  }

  /** Sets a Radix [role="switch"] strictly to the desired aria-checked state. */
  async setSwitch(switchLocator: Locator, enabled: boolean): Promise<void> {
    await expect(switchLocator).toBeVisible();
    const checked = (await switchLocator.getAttribute('aria-checked')) === 'true';
    if (checked !== enabled) {
      await switchLocator.click();
      await expect(switchLocator).toHaveAttribute('aria-checked', String(enabled));
    }
  }

  /** Waits for an ARIA <dialog> confirm modal and clicks its primary action button. */
  async confirmDialog(buttonName: string | RegExp): Promise<void> {
    const dialog = this.page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: buttonName }).click();
    await expect(dialog).toBeHidden();
  }

  /**
   * Handles SWAYAM Plus Preprod brief ISR/cache lag (2–15s) right after publishing
   * a course or internship listing via expect.poll() instead of fixed sleeps.
   */
  async waitForPublishedPage(route: string, expectedText: string | RegExp): Promise<void> {
    await expect
      .poll(
        async () => {
          const response = await this.page.goto(route, { waitUntil: 'domcontentloaded' });
          if (!response || response.status() >= 400) return false;
          const text = (await this.page.textContent('body')) ?? '';
          return typeof expectedText === 'string'
            ? text.toLowerCase().includes(expectedText.toLowerCase())
            : expectedText.test(text);
        },
        {
          timeout: Env.cachePollTimeoutMs,
          intervals: [2000, 3000, 5000],
          message: `Timed out waiting for published content at ${route}`,
        }
      )
      .toBe(true);
  }

  async attachScreenshot(name: string): Promise<Buffer> {
    return this.page.screenshot({ fullPage: true, path: undefined }).then((buf) => {
      void name;
      return buf;
    });
  }
}
