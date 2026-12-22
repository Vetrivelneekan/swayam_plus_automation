import { expect, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

/**
 * Admin Console Page Object (/admin):
 * Proposals forwarding, Course create/schedule/publish, Partner Config unlock & In-portal SSO,
 * Nodal activation, PIC committee management, Internships publishing & Talent Search toggles.
 */
export class AdminPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openDashboard(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminHome);
    await expect(this.page).toHaveURL(/\/admin/);
  }

  async openCourses(query?: string): Promise<void> {
    const url = query
      ? `${STATIC_DATA.routes.adminCourses}?q=${encodeURIComponent(query)}`
      : STATIC_DATA.routes.adminCourses;
    await this.goto(url);
    await expect(this.page).toHaveURL(/\/admin\/courses/);
  }

  async openPartnerConfig(partnerSlug: string): Promise<void> {
    await this.goto(`/admin/partners/${encodeURIComponent(partnerSlug)}?tab=config`);
    await expect(this.page.getByText(/in-portal enrollment/i).first()).toBeVisible();
  }

  async openProposals(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminProposals);
    await expect(this.page).toHaveURL(/\/admin\/partner-applications\/proposals/);
  }

  async openPicCommittee(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminPic);
    await expect(this.page).toHaveURL(/\/admin\/pic/);
  }

  async openAgencies(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminAgencies);
    await expect(this.page).toHaveURL(/\/admin\/agencies/);
  }

  async openInternships(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminInternships);
    await expect(this.page).toHaveURL(/\/admin\/internships/);
  }

  async openUsers(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminUsers);
    await expect(this.page).toHaveURL(/\/admin\/users/);
  }

  async setInPortalEnrollment(partnerSlug: string, enabled: boolean): Promise<void> {
    await this.openPartnerConfig(partnerSlug);
    const sw = this.page.getByRole('switch', { name: /in-portal enrollment/i }).first();
    await this.setSwitch(sw, enabled);
  }

  async publishCourseFromEditor(slug: string): Promise<void> {
    await this.goto(`/admin/courses/${encodeURIComponent(slug)}`);
    const publishBtn = this.page.getByRole('button', { name: /^publish$/i }).first();
    await expect(publishBtn).toBeVisible();

    const statusResPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.courseStatus.test(new URL(res.url()).pathname) && res.request().method() === 'POST'
    );
    await publishBtn.click();
    const res = await statusResPromise;
    expect([200, 201]).toContain(res.status());
  }

  async expectCoursePublished(title: string): Promise<void> {
    await this.openCourses(title);
    const row = this.page.locator('tr, article, div').filter({ hasText: title }).first();
    await expect(row).toBeVisible();
    await expect(row.getByText(/published/i).first()).toBeVisible();
  }

  /** Unlocks all 3 Course editing switches on /admin/partners/<slug>?tab=config (KT Section 03). */
  async unlockPartnerCourseEditPermissions(partnerSlug: string): Promise<void> {
    await this.openPartnerConfig(partnerSlug);
    const switches = this.page.getByRole('switch');
    const count = await switches.count();
    for (let i = 0; i < count; i++) {
      const sw = switches.nth(i);
      const label = (await sw.getAttribute('aria-label')) ?? '';
      if (/delivery|assessment|curriculum/i.test(label)) {
        await this.setSwitch(sw, true);
      }
    }
  }

  /** Approves a pending Partner EOI inside /admin/partner-applications. */
  async approvePartnerEoi(orgName: string): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminPartnerApps);
    const row = this.page.locator('tr, article, div').filter({ hasText: orgName }).first();
    await expect(row).toBeVisible();
    await row.getByRole('link', { name: /review|view|open/i }).or(row).first().click();
    await this.page.getByRole('button', { name: /approve eoi|approve/i }).first().click();
    const dlg = this.page.getByRole('dialog');
    if (await dlg.isVisible().catch(() => false)) {
      await dlg.getByRole('button', { name: /approve|confirm/i }).first().click();
    }
    await expect(this.page.getByText(/awaiting diligence|approved/i).first()).toBeVisible({ timeout: 15_000 });
  }

  /** Approves Partner Due Diligence, records signed MOU PDF (1–10 yr), and onboards Partner. */
  async approveDdRecordMouAndOnboard(orgName: string, mouPdfPath: string): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminPartnerApps);
    const row = this.page.locator('tr, article, div').filter({ hasText: orgName }).first();
    await expect(row).toBeVisible();
    await row.click();

    await this.page.getByRole('button', { name: /approve.*company|approve diligence|approve/i }).first().click();
    const mouBtn = this.page.getByRole('button', { name: /record.*mou|upload.*mou/i }).first();
    await expect(mouBtn).toBeVisible({ timeout: 15_000 });
    await mouBtn.click();

    const fileInput = this.page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(mouPdfPath);
    await this.page.getByRole('button', { name: /save|record|submit/i }).first().click();

    const onboardBtn = this.page.getByRole('button', { name: /onboard partner/i }).first();
    if (await onboardBtn.isVisible().catch(() => false)) {
      await onboardBtn.click();
    }
    await expect(this.page.getByText(/onboarded|workspace|active/i).first()).toBeVisible({ timeout: 20_000 });
  }

  /** 1-click Nodal Agency activation (NO confirm modal, 0 emails — KT Section 04). */
  async activateAgencyOneClick(agencyName: string): Promise<void> {
    await this.openAgencies();
    const row = this.page.locator('tr, article, div').filter({ hasText: agencyName }).first();
    await expect(row).toBeVisible();
    await row.click();
    await this.page.getByRole('button', { name: /activate agency/i }).first().click();
    await expect(this.page.getByText(/\bactive\b/i).first()).toBeVisible({ timeout: 15_000 });
  }

  /** Adds a PIC Committee Reviewer inside /admin/pic (0 welcome email — KT Section 05). */
  async createPicMember(email: string, name?: string): Promise<void> {
    await this.openPicCommittee();
    await this.page.getByRole('button', { name: /add pic|new pic/i }).first().click();
    await expect(this.page.getByRole('dialog')).toBeVisible();
    await this.page.getByLabel(/email/i).first().fill(email);
    if (name) {
      const nameInput = this.page.getByLabel(/name/i).first();
      if (await nameInput.isVisible().catch(() => false)) await nameInput.fill(name);
    }
    await this.page.getByRole('button', { name: /add|create|save/i }).first().click();
    await expect(this.page.getByText(email).first()).toBeVisible({ timeout: 15_000 });
  }

  /** Enables Employer Talent Search override on /admin/internships/employers/<slug>. */
  async setEmployerTalentSearch(employerSlug: string, option: 'On' | 'Off' | 'Default'): Promise<void> {
    await this.goto(`/admin/internships/employers/${encodeURIComponent(employerSlug)}`);
    const combo = this.page.getByRole('combobox').first();
    await this.selectComboboxOption(combo, new RegExp(`^${option}`, 'i'));
  }
}
