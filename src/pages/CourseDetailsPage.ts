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
      this.page.getByText(/you're registered|registered!|go to my learning|continue learning/i).first()
    ).toBeVisible({ timeout: 25_000 });
  }
}
