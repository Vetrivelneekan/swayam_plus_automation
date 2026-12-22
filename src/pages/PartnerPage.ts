import { expect, type Page } from '@playwright/test';
import type { CourseProposalData } from '@models/types';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

/**
 * Course Partner Portal Page Object:
 * /eoi, Due Diligence, /partner/proposals, 10-tab Detailed Course Info,
 * Nodal Agency Mapping, Live Course Edit / Change Request Diff, and /partner/integration.
 */
export class PartnerPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openHome(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerHome);
    await expect(this.page).toHaveURL(/\/partner/);
  }

  async openProposals(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerProposals);
    await expect(this.page).toHaveURL(/\/partner\/proposals/);
  }

  async openCourses(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerCourses);
    await expect(this.page).toHaveURL(/\/partner\/courses/);
  }

  async openCourseChanges(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerCourseChanges);
    await expect(this.page).toHaveURL(/\/partner\/course-changes/);
  }

  async openAgencies(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerAgencies);
    await expect(this.page).toHaveURL(/\/partner\/agencies/);
  }

  async openIntegration(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerIntegration);
    await expect(this.page).toHaveURL(/\/partner\/integration/);
  }

  async expectProposalStatus(courseTitle: string, expectedStatus: string | RegExp): Promise<void> {
    await this.openProposals();
    const card = this.page.locator('tr, article, div').filter({ hasText: courseTitle }).first();
    await expect(card).toBeVisible();
    await expect(card.getByText(expectedStatus).first()).toBeVisible();
  }

  async startCourseProposal(course: CourseProposalData): Promise<void> {
    await this.openProposals();
    await this.page.getByRole('button', { name: /propose.*course|new proposal/i }).first().click();

    const titleInput = this.page.getByLabel(/course title|title/i).first();
    await expect(titleInput).toBeVisible();
    await titleInput.fill(course.title);

    const summaryInput = this.page.getByLabel(/abstract|summary|description/i).first();
    if (await summaryInput.isVisible().catch(() => false)) {
      await summaryInput.fill(course.summary);
    }
  }

  async mapNodalAgencyOnCourse(courseSlug: string, agencyName: string): Promise<void> {
    await this.goto(`/partner/courses/${encodeURIComponent(courseSlug)}?tab=registration`);
    const trigger = this.page.getByRole('combobox', { name: /nodal agency|agency/i }).first();
    await this.selectComboboxOption(trigger, new RegExp(agencyName, 'i'));

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.mapAgency.test(new URL(res.url()).pathname) && res.request().method() === 'PUT'
    );
    const saveBtn = this.page.getByRole('button', { name: /save|assign/i }).first();
    if (await saveBtn.isVisible().catch(() => false)) await saveBtn.click();
    const res = await resPromise;
    expect(res.status()).toBe(200);
  }
}
