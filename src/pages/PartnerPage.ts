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

  /** Submits public 3-step Partner EOI (/eoi, 0 uploads — KT Guide Section 03 Stage 1). */
  async submitPublicEoi(org: {
    name: string;
    email: string;
    phone: string;
    website: string;
    address: string;
    year: string;
    contactName: string;
    designation: string;
  }): Promise<void> {
    await this.goto(STATIC_DATA.routes.eoiPartner);
    await this.page.getByLabel(/organisation name|organization name/i).first().fill(org.name);
    const addr = this.page.getByLabel(/address/i).first();
    if (await addr.isVisible().catch(() => false)) await addr.fill(org.address);
    const phone = this.page.getByLabel(/phone|mobile/i).first();
    if (await phone.isVisible().catch(() => false)) await phone.fill(org.phone);
    const email = this.page.locator('input[type="email"]').first();
    await email.fill(org.email);
    const web = this.page.getByLabel(/website/i).first();
    if (await web.isVisible().catch(() => false)) await web.fill(org.website);
    const yr = this.page.getByLabel(/year/i).first();
    if (await yr.isVisible().catch(() => false)) await yr.fill(org.year);

    const sectorCombo = this.page.getByRole('combobox').first();
    if (await sectorCombo.isVisible().catch(() => false)) {
      await sectorCombo.click();
      await this.page.getByRole('option').first().click();
    }
    await this.page.getByRole('button', { name: /next|continue/i }).first().click();

    // Step 2: The Person (note: /images/form-person.jpg returns 404 on preprod)
    const cName = this.page.getByLabel(/full name|name/i).first();
    await expect(cName).toBeVisible();
    await cName.fill(org.contactName);
    const cEmail = this.page.locator('input[type="email"]').first();
    if (await cEmail.isVisible().catch(() => false)) await cEmail.fill(org.email);
    const cPhone = this.page.getByLabel(/phone|mobile/i).first();
    if (await cPhone.isVisible().catch(() => false)) await cPhone.fill(org.phone);
    const desig = this.page.getByLabel(/designation|role/i).first();
    if (await desig.isVisible().catch(() => false)) await desig.fill(org.designation);
    const combos = this.page.getByRole('combobox');
    const comboCount = await combos.count();
    for (let i = 0; i < comboCount; i++) {
      const cb = combos.nth(i);
      if (await cb.isVisible().catch(() => false)) {
        await cb.click();
        await this.page.getByRole('option').first().click();
      }
    }
    await this.page.getByRole('button', { name: /next|continue/i }).first().click();

    // Step 3: Declaration & Submit
    const checkbox = this.page.getByRole('checkbox').first();
    if (await checkbox.isVisible().catch(() => false)) await checkbox.check();
    await this.page.getByRole('button', { name: /submit/i }).first().click();
    await expect(this.page.getByText(/received|thank you|submitted|working days/i).first()).toBeVisible({
      timeout: 20_000,
    });
  }

  /** Creates a Nodal Agency from /partner/agencies (6 fields, 0 uploads — KT Guide Section 04). */
  async createNodalAgency(agency: {
    name: string;
    email: string;
    phone: string;
    contactName: string;
  }): Promise<void> {
    await this.openAgencies();
    await this.page.getByRole('button', { name: /onboard|add.*agency|new agency/i }).first().click();
    await expect(this.page.getByRole('dialog')).toBeVisible();
    await this.page.getByLabel(/agency name|organisation name|name/i).first().fill(agency.name);
    await this.page.getByLabel(/email/i).first().fill(agency.email);
    const phone = this.page.getByLabel(/phone|mobile/i).first();
    if (await phone.isVisible().catch(() => false)) await phone.fill(agency.phone);
    const spoc = this.page.getByLabel(/contact|person|spoc/i).first();
    if (await spoc.isVisible().catch(() => false)) await spoc.fill(agency.contactName);
    await this.page.getByRole('button', { name: /create|submit|save/i }).first().click();
    await expect(this.page.getByText(/waiting for swayam plus activation/i).first()).toBeVisible({
      timeout: 15_000,
    });
  }
}
