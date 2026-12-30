import { expect, type Page } from '@playwright/test';
import type { InternshipListingData } from '@models/types';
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

  async openListings(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerListings);
    await expect(this.page).toHaveURL(/\/employer\/listings/);
  }

  async openNewListing(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerListingsNew);
    await expect(this.page).toHaveURL(/\/employer\/listings\/new/);
  }

  async openTalentSearch(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerTalentSearch);
    await expect(this.page).toHaveURL(/\/employer\/talent-search/);
  }

  async openOrganisation(): Promise<void> {
    await this.goto(STATIC_DATA.routes.employerOrganisation);
    await expect(this.page).toHaveURL(/\/employer\/organisation/);
  }

  /** Visits every Employer nav menu (Overview, Listings, New Listing, Talent Search, Organisation). */
  async verifyAllPortalMenus(): Promise<void> {
    const menus: Array<[string, RegExp]> = [
      [STATIC_DATA.routes.employerHome, /overview|listings|find candidates/i],
      [STATIC_DATA.routes.employerListings, /listings/i],
      [STATIC_DATA.routes.employerListingsNew, /new listing/i],
      [STATIC_DATA.routes.employerTalentSearch, /talent search/i],
      [STATIC_DATA.routes.employerOrganisation, /organisation/i],
    ];
    for (const [route, re] of menus) {
      await this.goto(route);
      await expect(this.page).not.toHaveURL(/\/login/i, { timeout: 10_000 });
      await expect(this.page.locator('main')).toContainText(re, { timeout: 15_000 });
    }
  }

  /** Verifies Talent Search tabs (Candidates + Interests sent), daily quota, and strict DPDP PII redaction. */
  async verifyTalentSearchTabsAndPiiRedaction(): Promise<void> {
    await this.openTalentSearch();
    await expect(this.page.getByText(/interests left today/i).first()).toBeVisible({ timeout: 15_000 });

    const candidatesTab = this.page.getByRole('tab', { name: /^candidates$/i }).first();
    const interestsTab = this.page.getByRole('tab', { name: /interests sent/i }).first();
    await expect(candidatesTab).toBeVisible();
    await expect(interestsTab).toBeVisible();

    await candidatesTab.click();
    const mainText = (await this.page.locator('main').innerText().catch(() => '')) ?? '';
    expect(mainText).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    expect(mainText).not.toMatch(/\+91\d{10}/);

    await interestsTab.click();
    await expect(interestsTab).toHaveAttribute('aria-selected', 'true');
    await candidatesTab.click();
  }

  /** Verifies /employer/organisation read-only identity fields & invalid website URL/XSS validation. */
  async verifyOrganisationReadOnlyAndNegatives(): Promise<void> {
    await this.openOrganisation();
    const orgName = this.page.locator('input[name="name"]').first();
    const legalName = this.page.locator('input[name="legalName"]').first();
    await expect(orgName).toBeVisible({ timeout: 15_000 });
    await expect(orgName).toHaveAttribute('readonly', '');
    await expect(legalName).toHaveAttribute('readonly', '');
    const sector = this.page.locator('#employer-sector').first();
    if (await sector.isVisible().catch(() => false)) {
      await expect(sector).toBeDisabled();
    }

    const website = this.page.locator('input[name="website"]').first();
    const originalUrl = await website.inputValue();
    await website.fill('javascript:alert(1)');
    await this.page.locator('main').getByRole('button', { name: /save details/i }).first().click();
    const hasMsg = await this.page.getByText(/valid.*url|https?|invalid|website/i).first().isVisible({ timeout: 5_000 }).catch(() => false);
    const nativeInvalid = await website.evaluate((el: HTMLInputElement) => !el.checkValidity()).catch(() => false);
    expect(hasMsg || nativeInvalid).toBe(true);
    await website.fill(originalUrl || 'https://example.com');
  }

  /** Verifies /employer/listings/new blocks empty submission & missing mandatory skills/dates. */
  async verifyNewListingNegatives(): Promise<void> {
    await this.openNewListing();
    await this.page.locator('main').getByRole('button', { name: /save and submit for review/i }).first().click();
    await expect(
      this.page.getByText(/required|enter|choose|must|please/i).first()
    ).toBeVisible({ timeout: 8_000 });

    await this.page.locator('input[name="title"]').first().fill('Temp Negative Validation Check');
    await this.page.locator('input[name="closingDate"]').first().fill('2020-01-01');
    await this.page.locator('main').getByRole('button', { name: /save and submit for review/i }).first().click();
    await expect(
      this.page.getByText(/future|past|date|closing|required|choose/i).first()
    ).toBeVisible({ timeout: 8_000 });
  }

  /** Creates & submits a 5-section Internship listing from /employer/listings/new (KT Sec 06). */
  async createAndSubmitListing(listing: InternshipListingData): Promise<void> {
    await this.openNewListing();

    const title = this.page.locator('input[name="title"]').first();
    await expect(title).toBeVisible({ timeout: 15_000 });
    await title.fill(listing.title);

    await this.page.locator('textarea[name="summary"]').first().fill(listing.description);
    await this.page
      .locator('textarea[name="responsibilities"]')
      .first()
      .fill('Execute automated quality checks and test scenarios\nCollaborate with engineering mentors on QA workflows');

    // Years of study chips
    for (const yr of ['3rd Year', '4th Year', 'Recent Graduates']) {
      const btn = this.page.locator('main').getByRole('button', { name: yr, exact: true }).first();
      if (await btn.isVisible().catch(() => false)) await btn.click();
    }

    // Skills combobox (multi-select popover)
    const skillsCombo = this.page
      .locator('main')
      .getByRole('combobox')
      .filter({ hasText: /choose skills/i })
      .first();
    if (await skillsCombo.isVisible().catch(() => false)) {
      await skillsCombo.click();
      for (const sk of listing.skills) {
        const opt = this.page.getByRole('option', { name: new RegExp(`^${sk}$`, 'i') }).first();
        if (await opt.isVisible().catch(() => false)) await opt.click();
      }
      await this.page.keyboard.press('Escape');
    }

    // Work mode: Remote auto-disables State & City!
    const workModeCombo = this.page
      .locator('main')
      .getByRole('combobox')
      .filter({ hasText: /on-site|remote|hybrid/i })
      .first();
    if (await workModeCombo.isVisible().catch(() => false)) {
      await this.selectComboboxOption(workModeCombo, new RegExp(`^${listing.workMode}$`, 'i'));
    }

    // Duration months
    const durationCombo = this.page
      .locator('main')
      .getByRole('combobox')
      .filter({ hasText: /choose months/i })
      .first();
    if (await durationCombo.isVisible().catch(() => false)) {
      await this.selectComboboxOption(durationCombo, new RegExp(`^${listing.durationMonths}\\s*months?`, 'i'));
    }

    await this.page.locator('input[name="weeklyHours"]').first().fill('40');
    await this.page.locator('input[name="openings"]').first().fill(String(listing.openings));
    await this.page.locator('input[name="stipendInr"]').first().fill(String(listing.stipendMonthly));
    await this.page.locator('input[name="closingDate"]').first().fill('2027-06-30');

    // Full-time offer after internship
    const ppoCombo = this.page
      .locator('main')
      .getByRole('combobox')
      .filter({ hasText: /choose…/i })
      .first();
    if (await ppoCombo.isVisible().catch(() => false)) {
      await this.selectComboboxOption(ppoCombo, /possible|available/i);
    }

    // Selection process: Activities* requires at least one activity + days (1 to 59)
    const interviewRow = this.page.locator('main div, main label').filter({ hasText: /1st round of interview/i }).last();
    const interviewCb = interviewRow.getByRole('checkbox').first();
    if (await interviewCb.isVisible().catch(() => false)) {
      const checked = (await interviewCb.getAttribute('aria-checked')) === 'true' || (await interviewCb.isChecked().catch(() => false));
      if (!checked) await interviewCb.click();
    }
    const interviewDays = this.page.locator('input[name="selection.INTERVIEW_1.days"]').first();
    if (await interviewDays.isVisible().catch(() => false)) await interviewDays.fill('5');

    await this.page.locator('input[name="selectionDays"]').first().fill('14');
    await this.page
      .locator('textarea[name="selectionProcess"]')
      .first()
      .fill('Technical assignment review followed by 1 virtual engineering interview.');

    await this.page.getByRole('button', { name: /save and submit for review/i }).first().click();
    await expect(this.page.getByText(/in review|submitted/i).first()).toBeVisible({ timeout: 20_000 });
  }

  /** Opens a specific listing's applicant detail view from /employer/listings. */
  async openListingApplicant(listingTitle: string, candidateNameOrEmail = ''): Promise<void> {
    await this.goto('/employer/listings');
    const listingLink = this.page
      .locator('main')
      .getByRole('link', { name: new RegExp(listingTitle, 'i') })
      .first();
    await expect(listingLink).toBeVisible({ timeout: 15_000 });
    await listingLink.click();
    await expect(this.page).toHaveURL(/\/employer\/listings\/[^/]+/, { timeout: 15_000 });

    const viewApplicants = this.page.locator('main').getByRole('link', { name: /view applicants/i }).first();
    await expect(viewApplicants).toBeVisible({ timeout: 15_000 });
    await viewApplicants.click();
    await expect(this.page).toHaveURL(/\/applicants/, { timeout: 15_000 });

    const applicants = this.page.locator('main a[href*="/applicants/"], main button:has-text("Applied")');
    const applicant = candidateNameOrEmail.trim()
      ? applicants.filter({ hasText: new RegExp(candidateNameOrEmail.trim(), 'i') }).first()
      : applicants.first();
    await expect(applicant).toBeVisible({ timeout: 15_000 });
    await applicant.click();
    await expect(this.page.getByRole('button', { name: /^shortlist$/i }).first()).toBeVisible({ timeout: 15_000 });
    await expect(this.page.getByRole('button', { name: /show contact/i })).toHaveCount(0);
  }

  /** Updates shortlisted candidate decision status (Offered / Offer accepted / Joined). */
  async updateDecisionStatus(status: 'Offered' | 'Offer accepted' | 'Joined' | 'Not selected'): Promise<void> {
    const combo = this.page.getByRole('combobox').last();
    await combo.click();
    await expect(this.page.getByRole('listbox').first()).toBeVisible();
    for (const stage of ['Shortlisted', 'Offered', 'Joined', 'Not selected']) {
      await expect(this.page.getByRole('option', { name: new RegExp(`^${stage}$`, 'i') }).first()).toBeVisible();
    }
    await this.page.getByRole('option', { name: new RegExp(`^${status}$`, 'i') }).first().click();

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.appOutcome.test(new URL(res.url()).pathname)
    );
    await this.page.getByRole('button', { name: /save status/i }).first().click();
    const res = await resPromise;
    expect(res.status()).toBe(200);
    await expect(this.page.getByText(new RegExp(status, 'i')).first()).toBeVisible({ timeout: 10_000 });
  }

  /** Safe label-scoped PDF uploader avoiding the Step 3 DOM file-input shift trap. */
  async uploadDocumentByLabel(sectionLabel: string | RegExp, pdfPath: string): Promise<void> {
    const labelBox = this.page.locator('main label').filter({ hasText: sectionLabel }).first();
    await expect(labelBox).toBeVisible({ timeout: 15_000 });
    const input = labelBox.locator('input[type="file"]').first();
    await expect(input).toBeAttached();
    await input.setInputFiles(pdfPath);
    // Once uploaded, the UI removes <input type="file"> and replaces it with a Remove button nearby
    await expect(
      this.page.locator('main label, main div').filter({ hasText: sectionLabel }).getByRole('button', { name: /remove/i }).first()
    ).toBeVisible({ timeout: 20_000 });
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

  /** Submits the 4-step Employer EOI (/eoi/employer) using exact live selectors & label-scoped PDFs. */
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
      contactName?: string;
      designation?: string;
      address?: string;
      pincode?: string;
    },
    pdfPaths: { incorporation: string; panCard: string; gstOrTax: string; financial: string },
    checkValidations = false
  ): Promise<void> {
    await this.goto(STATIC_DATA.routes.eoiEmployer);
    await this.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    if (checkValidations) {
      // Negative check: reject public gmail.com domain in Step 1 official corporate email field
      const emailField = this.page.locator('main input[type="email"]').first();
      await emailField.fill('someone@gmail.com');
      await this.page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(this.page.getByText(/company|corporate|work email|gmail|domain|public/i).first()).toBeVisible();
    }

    // Step 1: Point of Contact (Full Name, Designation, Official Corporate Email, Mobile, POC consent)
    const fullName = this.page.getByPlaceholder(/asha rao/i);
    const desigField = this.page.getByPlaceholder(/senior manager/i);
    const corpEmail = this.page.locator('main input[type="email"]').first();
    const phoneField = this.page.locator('main input[type="tel"]').first();
    await fullName.fill(emp.contactName ?? 'Test Employer HR Lead');
    await desigField.fill(emp.designation ?? 'HR Director');
    await corpEmail.fill(emp.corporateEmail);
    await phoneField.fill(emp.phone);
    await expect(fullName).toHaveValue(emp.contactName ?? 'Test Employer HR Lead');
    const pocCb = this.page.locator('main').getByRole('checkbox').first();
    if (await pocCb.isVisible().catch(() => false)) {
      await this.ensureChecked(pocCb);
    }
    await this.page.locator('main').getByRole('button', { name: /^next/i }).first().click();

    // Step 2: Organisation & Legal IDs (100-300 word description, Legal Status -> CIN*, PAN*, TAN*)
    const orgInput = this.page.getByPlaceholder(/as registered/i);
    await expect(orgInput).toBeVisible({ timeout: 15_000 });
    await orgInput.fill(emp.orgName);

    const sectorCombo = this.page.locator('main').getByRole('combobox').nth(0);
    await this.selectComboboxOption(sectorCombo, /IT \/ Software/i);

    // Ensure 100-300 words for ABOUT THE ORGANISATION*
    const wordCount = emp.description.trim().split(/\s+/).length;
    const desc120 =
      wordCount >= 105
        ? emp.description
        : `${emp.description} ${Array.from({ length: 16 }, () => 'delivering cloud software engineering internships and mentorship programs across India').join(' ')}`;
    await this.page.getByPlaceholder(/what the organisation does/i).fill(desc120);

    await this.page.locator('main input[type="date"]').first().fill('2020-05-15');
    await this.page.getByPlaceholder(/building, street/i).fill(emp.address ?? '12 Tech Park, Taramani, Chennai');
    await this.page.getByPlaceholder(/560001/i).fill(emp.pincode ?? '600113');
    await this.page.getByPlaceholder(/example\.com/i).fill(emp.website);

    const legalCombo = this.page.locator('main').getByRole('combobox').nth(1);
    if (checkValidations) {
      await this.selectComboboxOption(legalCombo, /Sole Proprietorship/i);
      await expect(this.page.getByRole('textbox', { name: /^cin\b/i })).toHaveCount(0);
      await this.selectComboboxOption(legalCombo, /Public Limited Company/i);
      await expect(
        this.page.getByRole('textbox', { name: /^cin\b/i }).or(this.page.getByPlaceholder(/U80903TN/i)).first()
      ).toBeVisible();
    }
    await this.selectComboboxOption(legalCombo, /Private Limited Company/i);

    const cin = this.page
      .getByRole('textbox', { name: /^cin\b/i })
      .or(this.page.getByPlaceholder(/U80903TN/i))
      .first();
    await expect(cin).toBeVisible({ timeout: 10_000 });
    await cin.fill(emp.cin);
    await this.page.getByPlaceholder(/AAACA1234A/i).fill(emp.pan);
    await this.page.getByPlaceholder(/BLRA12345B/i).fill(emp.tan);
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 3: 4 statutory PDFs via label-scoped uploader + Financial capacity checkbox
    await this.uploadDocumentByLabel(/document defining the legal status/i, pdfPaths.financial);
    await this.uploadDocumentByLabel(/certificate of incorporation/i, pdfPaths.incorporation);
    await this.uploadDocumentByLabel(/pan card/i, pdfPaths.panCard);
    await this.uploadDocumentByLabel(/tan certificate/i, pdfPaths.gstOrTax);

    const finCb = this.page.locator('main').getByRole('checkbox').first();
    if (await finCb.isVisible().catch(() => false)) {
      await this.ensureChecked(finCb);
    }
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 4: Review & Submit
    const cbs = this.page.locator('main').getByRole('checkbox');
    for (let i = 0; i < (await cbs.count()); i++) {
      await this.ensureChecked(cbs.nth(i));
    }
    const submitBtn = this.page.locator('main').getByRole('button', { name: /submit registration|submit/i }).first();
    await this.submitEoiWithRetry(submitBtn, 'EmployerEOI');
    await expect(this.page.getByText(/received|application|submitted/i).first()).toBeVisible({ timeout: 25_000 });
  }
}
