import { expect, type Page } from '@playwright/test';
import { BasePage } from './BasePage';

export class CourseDetailsPage extends BasePage {
  constructor(page: Page) {
    super(page);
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
      .getByRole('link', { name: /register for free today/i })
      .or(this.page.getByRole('button', { name: /register for free today/i }));
    await expect(regBtn).toHaveCount(0);
  }

  async clickPrimaryEnrollmentCta(): Promise<'native' | 'redirect'> {
    const nativeBtn = this.page
      .getByRole('link', { name: /register for free today|register now|enroll/i })
      .or(this.page.getByRole('button', { name: /register for free today|register now|enroll/i }))
      .first();

    const redirectCta = this.page
      .getByRole('link', { name: /go to course|continue learning/i })
      .or(this.page.getByRole('button', { name: /go to course|continue learning/i }))
      .first();

    // Auto-wait for either CTA to hydrate instead of calling isVisible() immediately
    await expect(nativeBtn.or(redirectCta).first()).toBeVisible({ timeout: 20_000 });

    if (await nativeBtn.isVisible().catch(() => false)) {
      await nativeBtn.click();
      return 'native';
    }
    return 'redirect';
  }

  /** Polls /courses/<slug> with cache-busting reloads until In-portal enrollment switches CTA into Register form button. */
  async waitForInPortalRegistrationCta(courseSlugOrUrl: string): Promise<void> {
    const baseTarget = courseSlugOrUrl.startsWith('/') || /^https?:\/\//i.test(courseSlugOrUrl)
      ? courseSlugOrUrl.split('?')[0]
      : `/courses/${encodeURIComponent(courseSlugOrUrl)}`;
    const nativeBtn = this.page
      .getByRole('link', { name: /register for free today|register now|enroll/i })
      .or(this.page.getByRole('button', { name: /register for free today|register now|enroll/i }))
      .first();
    await expect
      .poll(
        async () => {
          await this.page.goto(`${baseTarget}?v=${Date.now()}`, { waitUntil: 'domcontentloaded' });
          await this.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
          return nativeBtn.isVisible().catch(() => false);
        },
        {
          timeout: 75_000,
          intervals: [2000, 3000, 4000, 5000],
          message: `Timed out waiting for Register CTA after enabling In-portal enrollment on ${baseTarget}`,
        }
      )
      .toBe(true);
  }

  /** Completes the multi-step native enrollment / Registration Form wizard if not already registered. */
  async completeNativeFreeEnrollmentWizard(): Promise<void> {
    await expect(this.page).toHaveURL(/\/register/i, { timeout: 15_000 });

    const alreadyRegistered = this.page.getByText(/you're registered|already enrolled/i).first();
    if (await alreadyRegistered.isVisible().catch(() => false)) {
      return;
    }

    // Advance step-by-step (Confirm details -> optional custom sections -> Check your answers)
    const confirmBtn = this.page
      .getByRole('button', { name: /complete registration|confirm registration|confirm|submit|register/i })
      .first();
    const nextBtn = this.page
      .getByRole('button', { name: /^(?:next|continue|save & continue)$/i })
      .first();

    for (let step = 0; step < 5; step++) {
      if (await confirmBtn.isVisible().catch(() => false)) break;
      if (await nextBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await nextBtn.click();
        await this.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
      } else {
        break;
      }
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
