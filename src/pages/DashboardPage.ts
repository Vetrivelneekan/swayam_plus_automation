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

  /** Visits every Learner portal menu & verifies all 5 Profile sections render cleanly. */
  async verifyAllMenusAndProfileSections(): Promise<void> {
    await this.openDashboard();
    await expect(this.page.locator('main')).toContainText(/my learning|browse all courses|courses/i, {
      timeout: 15_000,
    });

    await this.openProfile();
    for (const section of [
      /personal details/i,
      /learner details/i,
      /identity & eligibility/i,
      /proof of age and address/i,
      /security/i,
    ]) {
      await expect(this.page.locator('main').getByText(section).first()).toBeVisible({ timeout: 10_000 });
    }

    await this.openInternshipsTracker();
    await expect(this.page.locator('main')).toContainText(/internships|turn on internships|applications/i, {
      timeout: 15_000,
    });
  }

  /** Verifies /internships filter controls, XSS query neutralization & invalid listing UUID handling. */
  async verifyPublicInternshipsFiltersAndGuards(): Promise<void> {
    await this.goto(STATIC_DATA.routes.internships);
    for (const filter of ['Course', 'Stipend', 'Work mode', 'Duration', 'Deadline', 'Skills', 'State']) {
      await expect(
        this.page.getByRole('button', { name: new RegExp(`^${filter}$`, 'i') }).first(),
        `Internship filter "${filter}"`
      ).toBeVisible({ timeout: 10_000 });
    }

    // XSS query payload must render harmlessly without script execution or 500
    let alerted = false;
    const onDialog = () => { alerted = true; };
    this.page.once('dialog', onDialog);
    await this.goto(`${STATIC_DATA.routes.internships}?q=${encodeURIComponent('<script>alert(1)</script>')}`);
    await expect(this.page.locator('main')).toBeVisible({ timeout: 10_000 });
    this.page.off('dialog', onDialog);
    expect(alerted).toBe(false);

    // Invalid UUID should display safe not-found/empty state rather than crash
    const res = await this.page.goto('/internships/00000000-0000-0000-0000-000000000000', {
      waitUntil: 'domcontentloaded',
    });
    expect([200, 404]).toContain(res?.status() ?? 200);
    await expect(this.page.locator('body')).toContainText(/not found|404|internships|browse/i, {
      timeout: 10_000,
    });
  }

  async isOnboardingScreen(): Promise<boolean> {
    return /\/profile/i.test(this.page.url()) || (await this.page.getByText(/complete your profile|personal details/i).first().isVisible().catch(() => false));
  }

  /** Submits empty onboarding form and auto-waits for inline required-field validations. */
  async expectOnboardingValidationOnEmptySubmit(): Promise<void> {
    await this.page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
    const saveBtn = this.page.getByRole('button', { name: /save|continue|submit|complete/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
    await expect(saveBtn).toBeEnabled({ timeout: 10_000 });
    await saveBtn.click();
    const errText = this.page
      .getByText(/first name is required|please fix the highlighted fields|must accept/i)
      .first();
    if (!(await this.isVisibleWithin(errText, 2_500))) {
      await saveBtn.click();
    }
    await expect(errText).toBeVisible({ timeout: 10_000 });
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

  /**
   * Completes the mandatory 3-step Internship Profile wizard inside the dialog (KT Guide Sec 02):
   * Step 1: About you (Headline*, Available from*)
   * Step 2: Where & how (Any work type, Any city radios)
   * Step 3: Résumé PDF (≤5 MB)* + min 1 Skill (+ Add skill) -> Turn on internships
   */
  async completeInternshipProfileWizard(resumePdfPath: string): Promise<void> {
    await this.openInternshipsTracker();

    const startBtn = this.page
      .locator('main')
      .getByRole('button', { name: /turn on internships|set up|get started/i })
      .first();
    const optedInMarker = this.page
      .locator('main')
      .getByText(/internships are on|no applications|your applications|edit internship profile|turn off internships|pause internships/i)
      .first();

    // Wait for /dashboard/internships hydration so isVisible() does not silently skip the wizard.
    await expect(startBtn.or(optedInMarker).first()).toBeVisible({ timeout: 15_000 });

    if (!(await startBtn.isVisible().catch(() => false))) {
      // Already configured for static learner accounts
      return;
    }
    await startBtn.click();

    const dlg = this.page.getByRole('dialog').first();
    await expect(dlg).toBeVisible({ timeout: 10_000 });

    // Step 1: About you
    const headline = dlg
      .getByPlaceholder(/final-year|b\.tech|headline/i)
      .or(dlg.locator('input:not([type="date"]):not([type="file"])'))
      .first();
    await expect(headline).toBeVisible({ timeout: 10_000 });
    await headline.fill('Final-year engineering student keen on Software & QA Automation');

    const availFrom = dlg.locator('input[type="date"]').first();
    if (await availFrom.isVisible().catch(() => false)) {
      await availFrom.fill('2027-01-10');
    }
    await dlg.getByRole('button', { name: /^continue$/i }).first().click();

    // Step 2: Where & how (radios: Any work type + Any city)
    const anyWork = dlg.getByRole('radio', { name: /any work type/i }).first();
    await expect(anyWork).toBeVisible({ timeout: 10_000 });
    await anyWork.check();
    const anyCity = dlg.getByRole('radio', { name: /any city/i }).first();
    if (await anyCity.isVisible().catch(() => false)) {
      await anyCity.check();
    }
    await dlg.getByRole('button', { name: /^continue$/i }).first().click();

    // Step 3: Résumé PDF + ≥1 Skill (+ Add skill)
    const fileInput = dlg.locator('input[type="file"]').first();
    await expect(fileInput).toBeAttached({ timeout: 10_000 });
    await fileInput.setInputFiles(resumePdfPath);
    await expect(dlg.getByText(/\.pdf|replace your/i).first()).toBeVisible({ timeout: 15_000 });

    const addSkillTrigger = dlg
      .getByRole('combobox', { name: /add a skill|add skill/i })
      .or(dlg.getByRole('combobox').filter({ hasText: /add skill/i }))
      .first();
    await expect(addSkillTrigger).toBeVisible({ timeout: 10_000 });
    await addSkillTrigger.click();

    const pythonOpt = this.page
      .getByRole('option', { name: /^python$/i })
      .first();
    await expect(pythonOpt).toBeVisible({ timeout: 10_000 });
    await pythonOpt.click();
    await expect(dlg.getByText(/python/i).first()).toBeVisible({ timeout: 10_000 });

    const turnOnBtn = dlg.getByRole('button', { name: /turn on internships/i }).first();
    await expect(turnOnBtn).toBeEnabled({ timeout: 10_000 });
    await turnOnBtn.click();
    await expect(dlg).toBeHidden({ timeout: 20_000 });

    // Confirm opt-in persists across reload
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
    await expect(this.page.locator('main').getByRole('button', { name: /^turn on internships$/i })).toHaveCount(0);
  }

  /** Searches /internships (ISR-safe poll) and submits a Learner application (KT Sec 02/06). */
  async applyToPublishedInternship(listingTitle: string): Promise<void> {
    await this.waitForPublishedPage(STATIC_DATA.routes.internships, listingTitle);
    const link = this.page
      .locator('main')
      .getByRole('link', { name: new RegExp(listingTitle, 'i') })
      .first();
    await expect(link).toBeVisible({ timeout: 15_000 });
    await link.click();
    await expect(this.page).toHaveURL(/\/internships\/[^/]+/, { timeout: 15_000 });
    await expect(this.page.getByText(/about|requirements|skills/i).first()).toBeVisible({ timeout: 15_000 });

    const applyBtn = this.page
      .locator('main')
      .getByRole('button', { name: /apply now|apply/i })
      .or(this.page.locator('main').getByRole('link', { name: /apply now|apply/i }))
      .first();
    await expect(applyBtn).toBeVisible({ timeout: 15_000 });
    await expect(applyBtn).toBeEnabled({ timeout: 15_000 });
    await applyBtn.click();

    const sendBtn = this.page
      .getByRole('button', { name: /agree & send application|send application/i })
      .first();
    await expect(sendBtn).toBeVisible({ timeout: 15_000 });

    const resPromise = this.page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === STATIC_DATA.apiPatterns.applyInternship &&
        res.request().method() === 'POST'
    );
    await sendBtn.click();

    const res = await resPromise;
    expect([200, 201]).toContain(res.status());
    await expect(this.page.getByText(/applied on|application sent|applied/i).first()).toBeVisible({
      timeout: 15_000,
    });
  }
}
