import { expect, type Page } from '@playwright/test';
import type { LearnerProfileData } from '@models/types';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

/**
 * Learner Portal Page Object: Onboarding (/profile), My Learning (/dashboard),
 * Profile & Security (/dashboard/profile), and Internship Profile (/dashboard/internships).
 */
export class DashboardPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openDashboard(): Promise<void> {
    await this.goto(STATIC_DATA.routes.dashboard);
    await expect(this.page).toHaveURL(/\/dashboard/);
  }

  async openProfile(): Promise<void> {
    await this.goto(STATIC_DATA.routes.dashboardProfile);
    await expect(this.page).toHaveURL(/\/dashboard\/profile/);
  }

  async openInternshipsTracker(): Promise<void> {
    await this.goto(STATIC_DATA.routes.dashboardInternships);
    await expect(this.page).toHaveURL(/\/dashboard\/internships/);
  }

  async isOnboardingScreen(): Promise<boolean> {
    return /\/profile/i.test(this.page.url()) || (await this.page.getByText(/complete your profile|personal details/i).first().isVisible().catch(() => false));
  }

  /** Submits empty onboarding form and auto-waits for inline required-field validations. */
  async expectOnboardingValidationOnEmptySubmit(): Promise<void> {
    const saveBtn = this.page.getByRole('button', { name: /save|continue|submit|complete/i }).first();
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
    await expect(
      this.page.getByText(/first name is required|please fix the highlighted fields|must accept/i).first()
    ).toBeVisible({ timeout: 10_000 });
  }

  async fillLearnerOnboarding(profile: LearnerProfileData): Promise<void> {
    await this.page.getByPlaceholder('First Name').first().fill(profile.firstName);
    await this.page.getByPlaceholder('Last Name').first().fill(profile.lastName);
    await this.page.getByPlaceholder('Mobile Number').first().fill(profile.mobile);

    const dob = this.page.locator('input[type="date"]').first();
    if (await dob.isVisible().catch(() => false)) {
      await dob.fill(profile.dob);
    }

    // Gender combobox
    const genderBtn = this.page.getByRole('combobox').filter({ hasText: /select gender/i }).first();
    if (await genderBtn.isVisible().catch(() => false)) {
      await this.selectComboboxOption(genderBtn, new RegExp(`^${profile.gender}$`, 'i'));
    }

    // State -> City cascade
    const stateBtn = this.page.getByRole('combobox').filter({ hasText: /select state/i }).first();
    if (await stateBtn.isVisible().catch(() => false)) {
      await this.selectComboboxOption(stateBtn, new RegExp(profile.state, 'i'));
      const cityBtn = this.page.getByRole('combobox').filter({ hasText: /select city/i }).first();
      await expect(cityBtn).toBeEnabled({ timeout: 10_000 });
      await this.selectComboboxOption(cityBtn, new RegExp(profile.city, 'i'));
    }

    await this.page.getByPlaceholder('Pincode').first().fill(profile.pincode);

    // Learner role -> Qualification (use "Others" or "Working Professional" to avoid full college dropdown chain)
    const roleBtn = this.page.getByRole('combobox').filter({ hasText: /select learner type/i }).first();
    if (await roleBtn.isVisible().catch(() => false)) {
      await this.selectComboboxOption(roleBtn, /others|working professional/i);
      const qualBtn = this.page.getByRole('combobox').filter({ hasText: /select qualification|highest qualification/i }).first();
      if (await qualBtn.isVisible().catch(() => false)) {
        await qualBtn.click();
        await this.page.getByRole('option').first().click();
      }
    }

    const passYear = this.page.getByPlaceholder('Year of Passing').first();
    if (await passYear.isVisible().catch(() => false)) {
      await passYear.fill('2023');
    }

    // DPDP Act data-sharing consent checkbox
    const consent = this.page.getByRole('checkbox', { name: /consent|dpdp/i }).first();
    if (await consent.isVisible().catch(() => false) && !(await consent.isChecked())) {
      await consent.check();
    }

    // Handle dynamic Employment Details ("Organisation Name *") revealed for Working Professional
    const orgBtn = this.page.getByRole('combobox').filter({ hasText: /select organisation/i }).first();
    if (await orgBtn.isVisible().catch(() => false)) {
      await orgBtn.click();
      await this.page.getByRole('option').first().click();
    }

    const saveBtn = this.page.getByRole('button', { name: /save & continue|save|continue|complete profile|submit/i }).first();
    await saveBtn.click();
    await expect(this.page).not.toHaveURL(/\/profile/i, { timeout: 20_000 });
  }

  async expectCourseInDashboard(title: string): Promise<void> {
    await this.openDashboard();
    await expect(this.page.getByText(new RegExp(title, 'i')).first()).toBeVisible({ timeout: 20_000 });
  }

  async expectInternshipStatus(title: string, status: string | RegExp): Promise<void> {
    await this.openInternshipsTracker();
    const row = this.page.locator('article, li, tr, div').filter({ hasText: new RegExp(title, 'i') }).first();
    await expect(row).toBeVisible();
    await expect(row.getByText(status).first()).toBeVisible();
  }
}
