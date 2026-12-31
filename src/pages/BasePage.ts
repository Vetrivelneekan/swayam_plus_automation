import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { Header } from '@components/common/Header';
import { Footer } from '@components/common/Footer';
import { Env } from '@utils/EnvUtil';

/**
 * Base Page Object containing genuinely common page interactions:
 * - Explicit Locator Priority (12-language SPA with zero app data-testid attributes; tests run in EN):
 *     1. Role / Accessible Label / Placeholder (`getByRole`, `getByLabel`, `getByPlaceholder`)
 *     2. Semantic CSS / Attribute (`button[role="checkbox"]`, `a[href^="/courses/"]`)
 *     3. Visible English text fallback (used last and isolated inside Page Objects)
 * - Header & Footer composition
 * - Radix combobox / switch / ARIA <dialog> helpers
 * - Client-rendered SPA data synchronization via `waitForApiData()` (waitForResponse) & `waitForPublishedPage()`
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

  /** Navigates safely, recovering from transient SPA redirect/hydration `net::ERR_ABORTED` races. */
  async gotoSafe(route: string, timeoutMs = 30_000): Promise<Response | null> {
    try {
      return await this.page.goto(route, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/ERR_ABORTED|interrupted by another navigation/i.test(msg)) {
        throw err;
      }
      await this.page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
      return this.page.goto(route, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => null);
    }
  }

  /** Reliable replacement for Playwright's deprecated locator.isVisible({ timeout }) which returns immediately. */
  async isVisibleWithin(locator: Locator, timeoutMs: number): Promise<boolean> {
    return locator
      .waitFor({ state: 'visible', timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);
  }

  /**
   * Standard SPA data synchronization helper (Comment #8):
   * Waits for the backing `/api/...` network response triggered by `action` so tests
   * synchronize on actual server data rather than element-only visibility or arbitrary sleeps.
   */
  async waitForApiData<T = unknown>(
    urlOrPattern: string | RegExp,
    action: () => Promise<void>,
    options: { method?: string; timeoutMs?: number; parseJson?: boolean } = {}
  ): Promise<{ status: number; ok: boolean; url: string; data: T | null }> {
    const timeout = options.timeoutMs ?? 20_000;
    const expectedMethod = options.method?.toUpperCase();
    const resPromise = this.page.waitForResponse(
      (res) => {
        const url = res.url();
        const urlMatches = typeof urlOrPattern === 'string' ? url.includes(urlOrPattern) : urlOrPattern.test(url);
        if (!urlMatches) return false;
        return expectedMethod ? res.request().method().toUpperCase() === expectedMethod : true;
      },
      { timeout }
    );
    await action();
    const res = await resPromise;
    let data: T | null = null;
    if (options.parseJson !== false) {
      data = (await res.json().catch(() => null)) as T | null;
    }
    return { status: res.status(), ok: res.ok(), url: res.url(), data };
  }

  async expectHeading(name: string | RegExp): Promise<void> {
    await expect(this.page.getByRole('heading', { name }).first()).toBeVisible();
  }

  /** Selects an option inside a visible Radix [role="combobox"] popover. */
  async selectComboboxOption(trigger: Locator, optionText: string | RegExp): Promise<void> {
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
    await trigger.click();
    const listbox = this.page.getByRole('listbox').or(this.page.locator('[role="listbox"]'));
    await expect(listbox.first()).toBeVisible();
    const option = this.page.getByRole('option', { name: optionText }).first();
    await expect(option).toBeAttached();
    try {
      await option.click({ timeout: 4_000 });
    } catch {
      // Fallback for compact viewports where a tall Radix popover clips past y=0
      await option.focus();
      await this.page.keyboard.press('Enter');
    }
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
          const response = await this.gotoSafe(route);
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

  /** Checks a Radix/HTML checkbox after centering it away from the sticky header. */
  async ensureChecked(cb: Locator): Promise<void> {
    if (await cb.isChecked().catch(() => false)) return;
    await cb.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
    await cb.check().catch(async () => {
      await expect(cb).toBeEnabled({ timeout: 5_000 }).catch(() => {});
      if (!(await cb.isChecked().catch(() => false))) await cb.click();
    });
    await expect(cb).toBeChecked({ timeout: 5_000 });
  }

  /** Submits an EOI/registration POST form and retries once if Preprod returns HTTP 429 with an explicit short Retry-After. */
  async submitEoiWithRetry(submitBtn: Locator, label: string): Promise<void> {
    await expect(submitBtn).toBeEnabled({ timeout: 10_000 });
    await submitBtn.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
    let postRes = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const postPromise = this.page
        .waitForResponse((res) => res.request().method() === 'POST' && /\/api\//i.test(res.url()), { timeout: 20_000 })
        .catch(() => null);
      await submitBtn.click();
      postRes = await postPromise;
      if (postRes?.status() !== 429) break;
      const hdrs = postRes.headers();
      const bodyTxt = await postRes.text().catch(() => '');
      const retryRaw = hdrs['retry-after'] || hdrs['ratelimit-reset'] || hdrs['x-ratelimit-reset'] || '';
      const parsed = Number(retryRaw);
      const deltaSec = Number.isFinite(parsed) && parsed > 1_700_000_000
        ? Math.max(1, Math.ceil(parsed - Date.now() / 1000))
        : (Number.isFinite(parsed) && parsed > 0 ? parsed : -1);
      process.stderr.write(
        `[${label}] HTTP 429 on attempt ${attempt} (${postRes.url()}): headers=${JSON.stringify({
          'retry-after': hdrs['retry-after'],
          'ratelimit-reset': hdrs['ratelimit-reset'],
          'x-ratelimit-reset': hdrs['x-ratelimit-reset'],
          'x-ratelimit-remaining': hdrs['x-ratelimit-remaining'],
        })} body=${bodyTxt}\n`
      );
      // Only wait and retry when server gives an explicit short cooldown (<= 65s)
      if (attempt === 2 || deltaSec <= 0 || deltaSec > 65) break;
      await this.page.waitForTimeout((deltaSec + 2) * 1000);
    }
    if (postRes) {
      const errBody = [200, 201].includes(postRes.status()) ? '' : `: ${await postRes.text().catch(() => '')}`;
      expect([200, 201], `${label} POST (${postRes.url()}) failed with HTTP ${postRes.status()}${errBody}`).toContain(
        postRes.status()
      );
    }
  }

  async attachScreenshot(name: string): Promise<Buffer> {
    return this.page.screenshot({ fullPage: true, path: undefined }).then((buf) => {
      void name;
      return buf;
    });
  }
}
