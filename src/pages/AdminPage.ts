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
}
