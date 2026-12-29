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

  /** Completes the 2-step native free enrollment wizard if not already registered. */
  async completeNativeFreeEnrollmentWizard(): Promise<void> {
    await expect(this.page).toHaveURL(/\/register/i, { timeout: 15_000 });

    const alreadyRegistered = this.page.getByText(/you're registered|already enrolled/i).first();
    if (await alreadyRegistered.isVisible().catch(() => false)) {
      return;
    }

    // Step 1 -> Step 2 (Continue)
    const nextBtn = this.page
      .getByRole('button', { name: /continue|next|save & continue/i })
      .first();
    await expect(nextBtn).toBeVisible({ timeout: 15_000 });
    await nextBtn.click();

    // Wait for declaration step checkbox(es) and check all visible required ones
    const checkboxes = this.page.getByRole('checkbox');
    await expect(checkboxes.first()).toBeVisible({ timeout: 15_000 });
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      const cb = checkboxes.nth(i);
      if ((await cb.isVisible().catch(() => false)) && !(await cb.isChecked().catch(() => false))) {
        await cb.check();
      }
    }

    const confirmBtn = this.page
      .getByRole('button', { name: /complete registration|confirm|submit|register/i })
      .first();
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
