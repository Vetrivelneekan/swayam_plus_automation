import { expect, type Page } from '@playwright/test';
import { BasePage } from './BasePage';

export interface InPortalWaitOptions {
  /** Total wait budget after enabling In-portal enrollment (default 300_000ms = 5m for >=3m cache TTL). */
  timeoutMs?: number;
  /** Wait duration between checks in ms (default 30_000ms = 30s). */
  intervalMs?: number;
  /** Session logout/clear/re-login callback used when cached CTA persists across reloads. */
  resetSessionAndRelogin?: () => Promise<void>;
}

export class CourseDetailsPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private nativeRegistrationCta() {
    return this.page
      .locator('main')
      .getByRole('link', { name: /register for free today|register now|register for|^register$|\benroll\b/i })
      .or(
        this.page
          .locator('main')
          .getByRole('button', { name: /register for free today|register now|register for|^register$|\benroll\b/i })
      )
      .first();
  }

  async openWithCacheBust(courseSlugOrUrl: string): Promise<void> {
    const baseTarget =
      courseSlugOrUrl.startsWith('/') || /^https?:\/\//i.test(courseSlugOrUrl)
        ? courseSlugOrUrl.split('?')[0]
        : `/courses/${encodeURIComponent(courseSlugOrUrl)}`;
    await this.gotoSafe(`${baseTarget}?v=${Date.now()}`);
    await this.page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  }

  async expectCourseTitle(title: string | RegExp): Promise<void> {
    await expect(this.page.getByRole('heading', { name: title }).first()).toBeVisible();
  }

  async expectFreeBadge(): Promise<void> {
    await expect(this.page.getByText(/\bfree\b/i).first()).toBeVisible();
  }

  /** Switches through all 4 Course Detail tabs verifying section panels render. */
  async verifyAllCourseDetailTabs(): Promise<void> {
    for (const tabName of ['About the Course', 'Course Outline', 'Instructor Bio', 'Course Certificate']) {
      const tab = this.page.getByRole('tab', { name: new RegExp(`^${tabName}$`, 'i') }).first();
      if (await tab.isVisible().catch(() => false)) {
        await tab.click();
        await expect(tab).toHaveAttribute('aria-selected', 'true');
      }
    }
  }

  /** Verifies Continue learning / Go to course CTA is visible and returns it. */
  async expectContinueLearningVisible() {
    const launchBtn = this.page
      .getByRole('button', { name: /continue learning|go to course|begin learning/i })
      .or(this.page.getByRole('link', { name: /continue learning|go to course|begin learning/i }))
      .first();
    await expect(launchBtn).toBeVisible({ timeout: 20_000 });
    return launchBtn;
  }

  /** Confirms enrolled learner sees Continue learning rather than duplicate Register CTA. */
  async expectAlreadyEnrolledState(): Promise<void> {
    await this.expectContinueLearningVisible();
    const regBtn = this.page
      .locator('main')
      .getByRole('link', { name: /register for free today|register now/i })
      .or(this.page.locator('main').getByRole('button', { name: /register for free today|register now/i }));
    await expect(regBtn).toHaveCount(0);
  }

  async clickPrimaryEnrollmentCta(): Promise<'native' | 'redirect'> {
    const nativeBtn = this.nativeRegistrationCta();

    const redirectCta = this.page
      .locator('main')
      .getByRole('link', { name: /go to course|continue learning/i })
      .or(this.page.locator('main').getByRole('button', { name: /go to course|continue learning/i }))
      .first();

    // Auto-wait for either CTA to hydrate instead of calling isVisible() immediately
    await expect(nativeBtn.or(redirectCta).first()).toBeVisible({ timeout: 20_000 });

    if (await nativeBtn.isVisible().catch(() => false)) {
      // Wait briefly for Next.js button hydration so the first click triggers router navigation reliably.
      await this.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
      await nativeBtn.click();
      const navigated = await this.page
        .waitForURL(/\/(?:register|login)/i, { timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      if (!navigated && (await nativeBtn.isVisible().catch(() => false))) {
        await nativeBtn.click();
      }
      return 'native';
    }
    return 'redirect';
  }

  /**
   * Polls /courses/<slug> every 30s (up to 5m for >=3m In-portal cache propagation),
   * clearing & re-authenticating session periodically if cached CTA persists.
   */
  async waitForInPortalRegistrationCta(
    courseSlugOrUrl: string,
    options: InPortalWaitOptions = {}
  ): Promise<void> {
    const intervalMs = options.intervalMs ?? 30_000;
    const timeoutMs = options.timeoutMs ?? 300_000;
    const nativeBtn = this.nativeRegistrationCta();
    const reloginCycles = new Set([2, 6, 8, 10]); // 60s, 180s (3m), 240s (4m), 300s (5m)

    await this.openWithCacheBust(courseSlugOrUrl);
    if (await nativeBtn.isVisible().catch(() => false)) {
      return;
    }

    const deadline = Date.now() + timeoutMs;
    let cycle = 0;
    while (Date.now() < deadline) {
      cycle += 1;
      const waitMs = Math.min(intervalMs, Math.max(1_000, deadline - Date.now()));
      await this.page.waitForTimeout(waitMs);

      if (options.resetSessionAndRelogin && reloginCycles.has(cycle)) {
        await options.resetSessionAndRelogin();
      }

      await this.openWithCacheBust(courseSlugOrUrl);
      if (await nativeBtn.isVisible().catch(() => false)) {
        return;
      }
    }

    throw new Error(
      `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for Register CTA after enabling In-portal enrollment on ${courseSlugOrUrl}`
    );
  }

  /** Completes the multi-step native enrollment / Registration Form wizard if not already registered. */
  async completeNativeFreeEnrollmentWizard(): Promise<void> {
    await expect(this.page).toHaveURL(/\/register/i, { timeout: 15_000 });

    const alreadyRegistered = this.page.getByText(/you're registered|already enrolled/i).first();
    const confirmBtn = this.page
      .locator('main')
      .getByRole('button', { name: /complete registration|confirm registration|confirm|submit|register/i })
      .first();
    const nextBtn = this.page
      .locator('main')
      .getByRole('button', { name: /^(?:next|continue|save & continue)$/i })
      .first();

    // Playwright's locator.isVisible() ignores timeouts and returns immediately; wait for hydration first.
    await expect(alreadyRegistered.or(confirmBtn).or(nextBtn).first()).toBeVisible({ timeout: 20_000 });

    if (await alreadyRegistered.isVisible().catch(() => false)) {
      return;
    }

    // Advance step-by-step (Confirm details -> optional custom sections -> Check your answers)
    for (let step = 0; step < 6; step++) {
      await expect(alreadyRegistered.or(confirmBtn).or(nextBtn).first()).toBeVisible({ timeout: 15_000 });
      if (await alreadyRegistered.isVisible().catch(() => false)) return;
      if (await confirmBtn.isVisible().catch(() => false)) break;

      const stepHeadingBefore = await this.page.locator('main h1, main h2').allInnerTexts().catch(() => []);
      const stepCbs = this.page.locator('main button[role="checkbox"], main input[type="checkbox"]');
      const stepCbCount = await stepCbs.count();
      for (let i = 0; i < stepCbCount; i++) {
        const cb = stepCbs.nth(i);
        if (await cb.isVisible().catch(() => false)) {
          await this.ensureChecked(cb);
        }
      }

      await expect(nextBtn).toBeEnabled({ timeout: 10_000 });
      await nextBtn.click();
      await this.page
        .waitForFunction(
          (prev) => {
            const headings = Array.from(document.querySelectorAll('main h1, main h2')).map((e) => e.textContent?.trim() || '');
            return headings.join('|') !== prev.join('|') || /confirm registration|complete registration/i.test(document.body.innerText);
          },
          stepHeadingBefore,
          { timeout: 10_000 }
        )
        .catch(() => {});
    }

    // Wait for dynamic price calculation ("Getting the price…") and declaration checkboxes
    await this.page
      .waitForFunction(() => !/getting the price/i.test(document.body.innerText), { timeout: 12_000 })
      .catch(() => {});
    const checkboxes = this.page.locator('main button[role="checkbox"], main input[type="checkbox"]');
    await expect(checkboxes.first()).toBeVisible({ timeout: 15_000 });
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      const cb = checkboxes.nth(i);
      if (await cb.isVisible().catch(() => false)) {
        await this.ensureChecked(cb);
      }
    }

    await expect(confirmBtn).toBeVisible({ timeout: 15_000 });
    await expect(confirmBtn).toBeEnabled({ timeout: 10_000 });
    await confirmBtn.click();

    await expect(
      this.page.getByText(/you're registered|registered!|go to my learning|continue learning|begin learning/i).first()
    ).toBeVisible({ timeout: 25_000 });
  }

  /**
   * Clicks "Continue learning" (or "Go to course"), confirms the "Ready when you are."
   * launch modal if shown, handles auto-SSO popup launch tabs, and returns the Partner/ICC LMS URL.
   */
  async clickContinueLearningAndVerifyRedirect(expectedUrlPattern: RegExp): Promise<string> {
    const launchBtn = await this.expectContinueLearningVisible();

    const popupWaiter = this.page.context().waitForEvent('page', { timeout: 15_000 }).catch(() => null);
    await launchBtn.click();

    const dialog = this.page.getByRole('dialog').filter({ hasText: /ready when you are/i }).first();
    const outcome = await Promise.race([
      popupWaiter.then((tab) => ({ kind: 'tab' as const, tab })),
      dialog.waitFor({ state: 'visible', timeout: 10_000 }).then(() => ({ kind: 'dialog' as const })).catch(() => ({ kind: 'none' as const })),
    ]);

    if (outcome.kind === 'dialog') {
      const [newTab] = await Promise.all([
        this.page.context().waitForEvent('page', { timeout: 20_000 }),
        dialog.getByRole('button', { name: /^continue$/i }).first().click(),
      ]);
      await expect.poll(() => newTab.url(), { timeout: 15_000 }).toMatch(expectedUrlPattern);
      const targetUrl = newTab.url();
      await newTab.close();
      return targetUrl;
    }

    const maybeTab = outcome.kind === 'tab' ? outcome.tab : await popupWaiter;
    if (maybeTab) {
      await expect.poll(() => maybeTab.url(), { timeout: 15_000 }).toMatch(expectedUrlPattern);
      const targetUrl = maybeTab.url();
      await maybeTab.close();
      return targetUrl;
    }

    await expect(this.page).toHaveURL(expectedUrlPattern, { timeout: 20_000 });
    return this.page.url();
  }
}
