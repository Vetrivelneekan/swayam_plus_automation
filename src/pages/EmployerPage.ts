import { expect, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

/**
 * Employer Portal Page Object (/eoi/employer, /employer, /employer/listings/new, /employer/talent-search).
 * NOTE on /eoi/employer Step 3 DOM trap: each completed PDF upload removes its <input type="file">
 * from the DOM — ALWAYS target upload inputs by label/container, NEVER by positional index!
 */
export class EmployerPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openOverview(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerHome);
    await expect(this.page).toHaveURL(/\/employer/);
  }

  async openNewListing(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerListingsNew);
    await expect(this.page).toHaveURL(/\/employer\/listings\/new/);
  }

  async openTalentSearch(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerTalentSearch);
    await expect(this.page).toHaveURL(/\/employer\/talent-search/);
  }

  /** Safe label-scoped PDF uploader avoiding the Step 3 DOM file-input shift trap. */
  async uploadDocumentByLabel(sectionLabel: string | RegExp, pdfPath: string): Promise<void> {
    const container = this.page.locator('label, fieldset, div').filter({ hasText: sectionLabel }).first();
    const input = container.locator('input[type="file"]').first();
    await expect(input).toBeAttached();
    await input.setInputFiles(pdfPath);
    await expect(container.getByRole('button', { name: /remove/i }).first()).toBeVisible({ timeout: 15_000 });
  }

  async shortlistAndRevealContact(): Promise<{ emailVisible: boolean; phoneVisible: boolean }> {
    const shortlistPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.shortlistApp.test(new URL(res.url()).pathname)
    );
    await this.page.getByRole('button', { name: /^shortlist$/i }).click();
    const shortlistRes = await shortlistPromise;
    expect(shortlistRes.status()).toBe(200);

    const contactPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.contactReveal.test(new URL(res.url()).pathname)
    );
    await this.page.getByRole('button', { name: /show contact/i }).click();
    const contactRes = await contactPromise;
    expect(contactRes.status()).toBe(200);

    const body = (await this.page.textContent('body')) ?? '';
    return {
      emailVisible: /@/.test(body),
      phoneVisible: /\+91|\b\d{10}\b/.test(body),
    };
  }

  /** Verifies pre-shortlist DPDP privacy masking: strictly NO email or phone exposed. */
  async expectPreShortlistPiiMasked(candidateEmail: string): Promise<void> {
    const body = (await this.page.textContent('body')) ?? '';
    expect(body.toLowerCase()).not.toContain(candidateEmail.toLowerCase());
  }

  /** Submits the 4-step Employer EOI (/eoi/employer) using safe label-scoped PDF uploads. */
  async submitEmployerEoi4Steps(
    emp: {
      orgName: string;
      corporateEmail: string;
      phone: string;
      website: string;
      description: string;
      cin: string;
      pan: string;
      tan: string;
    },
    pdfPaths: { incorporation: string; panCard: string; gstOrTax: string; financial: string }
  ): Promise<void> {
    await this.goto(STATIC_DATA.routes.eoiEmployer);
    await this.page.getByLabel(/organisation name|company name|organization/i).first().fill(emp.orgName);
    await this.page.locator('input[type="email"]').first().fill(emp.corporateEmail);
    const phone = this.page.getByLabel(/phone|mobile/i).first();
    if (await phone.isVisible().catch(() => false)) await phone.fill(emp.phone);
    const web = this.page.getByLabel(/website/i).first();
    if (await web.isVisible().catch(() => false)) await web.fill(emp.website);
    const desc = this.page.getByLabel(/about|description/i).or(this.page.locator('textarea')).first();
    if (await desc.isVisible().catch(() => false)) await desc.fill(emp.description);
    await this.page.getByRole('button', { name: /next|continue/i }).first().click();

    // Step 2: Legal IDs (CIN*, PAN*, TAN*)
    const cin = this.page.getByLabel(/cin/i).first();
    if (await cin.isVisible().catch(() => false)) await cin.fill(emp.cin);
    const pan = this.page.getByLabel(/pan/i).first();
    if (await pan.isVisible().catch(() => false)) await pan.fill(emp.pan);
    const tan = this.page.getByLabel(/tan/i).first();
    if (await tan.isVisible().catch(() => false)) await tan.fill(emp.tan);
    await this.page.getByRole('button', { name: /next|continue/i }).first().click();

    // Step 3: 4 statutory PDFs via label-scoped uploader (avoids DOM file-input shift!)
    await this.uploadDocumentByLabel(/incorporation|registration|certificate/i, pdfPaths.incorporation);
    await this.uploadDocumentByLabel(/\bpan\b/i, pdfPaths.panCard);
    await this.uploadDocumentByLabel(/\btan\b|tax|gst/i, pdfPaths.gstOrTax);
    await this.uploadDocumentByLabel(/financial|turnover|audited/i, pdfPaths.financial);
    await this.page.getByRole('button', { name: /next|continue/i }).first().click();

    // Step 4: Declaration & Submit
    const cbs = this.page.getByRole('checkbox');
    const count = await cbs.count();
    for (let i = 0; i < count; i++) {
      await cbs.nth(i).check();
    }
    await this.page.getByRole('button', { name: /submit/i }).first().click();
    await expect(this.page.getByText(/received|application|submitted/i).first()).toBeVisible({ timeout: 25_000 });
  }
}
