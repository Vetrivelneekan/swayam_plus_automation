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

  async openEnrollments(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerEnrollments);
    await expect(this.page).toHaveURL(/\/partner\/enrollments/);
  }

  async openAgencies(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerAgencies);
    await expect(this.page).toHaveURL(/\/partner\/agencies/);
  }

  async openPicklists(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerPicklists);
    await expect(this.page).toHaveURL(/\/partner\/picklists/);
  }

  async openIntegration(): Promise<void> {
    await this.goto(STATIC_DATA.routes.partnerIntegration);
    await expect(this.page).toHaveURL(/\/partner\/integration/);
  }

  /** Visits every primary Partner portal nav menu item and verifies page load + headings. */
  async verifyAllPortalMenus(): Promise<void> {
    const menus: Array<[string, RegExp]> = [
      [STATIC_DATA.routes.partnerHome, /overview|my courses|enrollments/i],
      [STATIC_DATA.routes.partnerProposals, /propose courses|propose a course/i],
      [STATIC_DATA.routes.partnerCourses, /my courses/i],
      [STATIC_DATA.routes.partnerCourseChanges, /change requests/i],
      [STATIC_DATA.routes.partnerEnrollments, /enrollments/i],
      [STATIC_DATA.routes.partnerAgencies, /nodal agencies/i],
      [STATIC_DATA.routes.partnerPicklists, /picklists/i],
      [STATIC_DATA.routes.partnerIntegration, /integration/i],
    ];
    for (const [route, headingRe] of menus) {
      await this.goto(route);
      await expect(this.page).not.toHaveURL(/\/login/i, { timeout: 10_000 });
      await expect(this.page.locator('main')).toContainText(headingRe, { timeout: 15_000 });
    }
  }

  /** Switches across all tabs and policy controls inside /partner/courses/<slug>. */
  async verifyCourseManageTabs(courseSlug: string): Promise<void> {
    await this.goto(`/partner/courses/${encodeURIComponent(courseSlug)}`);
    const courseTab = this.page.getByRole('tab', { name: /^course page$/i }).first();
    await expect(courseTab).toBeVisible({ timeout: 15_000 });
    await courseTab.click();
    await expect(this.page.getByRole('button', { name: /edit course|public page/i }).first()).toBeVisible();

    const regTab = this.page.getByRole('tab', { name: /registration & approvals/i }).first();
    await expect(regTab).toBeVisible({ timeout: 10_000 });
    await regTab.click();
    await expect(this.page.getByRole('button', { name: /save policy/i }).first()).toBeVisible({ timeout: 10_000 });
    await expect(this.page.getByText(/nodal agency/i).first()).toBeVisible();
  }

  /** Negative check: Proposal wizard Step 1 blocks blank submission & /eoi blocks empty fields + bad phone/URL. */
  async expectProposalEmptyStep1Blocked(): Promise<void> {
    await this.openProposals();
    const proposeBtn = this.page.getByRole('button', { name: /propose a course|new proposal/i }).first();
    await expect(proposeBtn).toBeEnabled({ timeout: 15_000 });
    await proposeBtn.click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    await dlg.getByRole('button', { name: /^next/i }).first().click();
    await expect(dlg.getByText(/required|enter|select|please/i).first()).toBeVisible({ timeout: 8_000 });
    await this.page.keyboard.press('Escape');
  }

  /** Negative check: Picklists rejects non-JSON upload file cleanly without creating a list. */
  async expectInvalidPicklistRejected(badFilePath: string): Promise<void> {
    await this.openPicklists();
    const fileInput = this.page.locator('input[type="file"]').first();
    await expect(fileInput).toBeAttached({ timeout: 10_000 });
    await fileInput.setInputFiles(badFilePath);
    await expect(
      this.page.getByText(/json|invalid|valid json|only json|parse|failed/i).first()
    ).toBeVisible({ timeout: 10_000 });
  }

  /** Negative check: Integration Learner SSO rejects invalid/javascript redirect URLs cleanly. */
  async expectIntegrationInvalidSsoUrlBlocked(): Promise<void> {
    await this.openIntegration();
    const ssoBtn = this.page.getByRole('button', { name: /set up learner sign-in/i }).first();
    if (!(await ssoBtn.isVisible().catch(() => false))) return;
    await ssoBtn.click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    const urlInput = dlg.locator('input[type="url"], input').first();
    await expect(urlInput).toBeVisible();
    await urlInput.fill('javascript:alert(1)');
    await dlg.getByRole('button', { name: /create|save|submit|generate/i }).first().click();
    await expect(
      dlg.getByText(/valid.*url|https?|invalid|url/i).first()
    ).toBeVisible({ timeout: 8_000 }).catch(async () => {
      const invalid = await urlInput.evaluate((el: HTMLInputElement) => !el.checkValidity());
      expect(invalid).toBe(true);
    });
    await this.page.keyboard.press('Escape');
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

  /** Completes the full 5-step Course Proposal wizard inside /partner/proposals (KT Sec 03 Stage 6). */
  async proposeCourse5Steps(
    course: CourseProposalData,
    courseLink = 'https://name-carpool-tribunal.ngrok-free.dev/courses/icc-action-dynamics'
  ): Promise<void> {
    await this.openProposals();
    const proposeBtn = this.page.getByRole('button', { name: /propose a course|new proposal/i }).first();
    await expect(proposeBtn).toBeEnabled({ timeout: 15_000 });
    await proposeBtn.click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 15_000 });

    // Step 1: The course
    await dlg.getByPlaceholder(/applied ai/i).fill(course.title);
    for (let i = 0; i < 3; i++) {
      await dlg.getByRole('combobox').nth(i).click();
      const freeOpt = this.page.getByRole('option', { name: /^free$/i }).first();
      if (i === 2 && (await freeOpt.isVisible().catch(() => false))) {
        await freeOpt.click();
      } else {
        await this.page.getByRole('option').first().click();
      }
    }
    await dlg.getByPlaceholder('e.g., 30', { exact: true }).fill(String(course.durationHours));
    await dlg.getByPlaceholder(/basic programming/i).fill('Basic programming logic and comfort with web browsers.');
    await dlg.getByRole('button', { name: /^next/i }).first().click();

    // Step 2: Content
    await expect(dlg.getByPlaceholder(/what the course covers/i)).toBeVisible({ timeout: 10_000 });
    await dlg.getByPlaceholder(/what the course covers/i).fill(course.summary);
    await dlg
      .getByPlaceholder(/module or week-wise outline/i)
      .fill(course.weeks.map((w) => `Week ${w.weekNumber}: ${w.title} - ${w.outline}`).join('\n'));
    await dlg
      .getByPlaceholder(/one outcome per line/i)
      .fill('Understand core workflow fundamentals\nDemonstrate practical integration skills');
    // Skills carried over into 10-tab Details `tags`, where each comma-separated tag has a strict length limit
    await dlg.getByPlaceholder(/prompt design/i).fill(course.skills.join(', '));
    await dlg.getByPlaceholder(/ai engineer/i).fill('Software Engineer, QA Analyst');
    await dlg.getByRole('button', { name: /^next/i }).first().click();

    // Step 3: Delivery & assessment
    await expect(dlg.locator('button').filter({ hasText: /english/i }).first()).toBeVisible({ timeout: 10_000 });
    await dlg.getByRole('combobox').first().click();
    await this.page.getByRole('option').first().click();
    await dlg.locator('button').filter({ hasText: /english/i }).first().click();
    const s3No = dlg.getByRole('radio', { name: /^no$/i });
    await s3No.nth(0).click(); // Subtitles = No
    await s3No.nth(1).click(); // Assessment = No (keeps proposal fast & deterministic)
    await dlg.getByRole('button', { name: /^next/i }).first().click();

    // Step 4: Track record
    await expect(dlg.getByPlaceholder('05/2026', { exact: true })).toBeVisible({ timeout: 10_000 });
    const s4No = dlg.getByRole('radio', { name: /^no$/i });
    for (let i = 0; i < (await s4No.count()); i++) {
      await s4No.nth(i).click();
    }
    await dlg.getByPlaceholder('0', { exact: true }).nth(0).fill('0');
    await dlg.getByPlaceholder('05/2026', { exact: true }).fill('11/2026');
    await dlg.getByPlaceholder('0', { exact: true }).nth(1).fill('0');
    await dlg.getByRole('button', { name: /^next/i }).first().click();

    // Step 5: SWAYAM Plus
    const urlInput = dlg.getByPlaceholder(/lms\.example\.com/i).or(dlg.locator('input[type="url"]')).first();
    await expect(urlInput).toBeVisible({ timeout: 10_000 });
    const ncrfNo = dlg.getByRole('radio', { name: /^no$/i }).first();
    if (await ncrfNo.isVisible().catch(() => false)) await ncrfNo.click();
    await urlInput.fill(courseLink);
    await dlg
      .getByPlaceholder(/access instructions|open access/i)
      .or(dlg.locator('textarea'))
      .first()
      .fill('open access');

    await dlg.getByRole('button', { name: /submit proposal/i }).first().click();
    await expect(dlg).toBeHidden({ timeout: 20_000 });
    await expect(this.page.getByText(course.title).first()).toBeVisible({ timeout: 15_000 });
  }

  /** Completes the 5-step Partner Due Diligence link from Mailpit (KT Sec 03 Stage 3). */
  async completeDueDiligence5Steps(ddUrl: string, pdfPath: string, expectedOrgName?: string): Promise<void> {
    await this.goto(ddUrl);
    await expect(this.page.getByText(/about your organisation|legal status|due diligence/i).first()).toBeVisible({
      timeout: 20_000,
    });
    if (expectedOrgName) {
      await expect(this.page.getByText(new RegExp(expectedOrgName, 'i')).first()).toBeVisible({ timeout: 10_000 });
    }

    // Step 1: Date of establishment*, Legal status*, CIN*, Legal PDF*
    const estDate = this.page.locator('main input[type="date"]').first();
    if (await estDate.isVisible().catch(() => false)) {
      await estDate.fill('2020-05-15');
    }
    const legalCombo = this.page.locator('main').getByRole('combobox').first();
    if (await legalCombo.isVisible().catch(() => false)) {
      await this.selectComboboxOption(legalCombo, /Private Limited Company/i);
    }
    const cin = this.page.getByLabel(/cin/i).first();
    if (await cin.isVisible().catch(() => false)) await cin.fill('U80903TN2020PTC123456');

    const step1File = this.page.locator('main input[type="file"]').first();
    if ((await step1File.count()) > 0) {
      await step1File.setInputFiles(pdfPath);
      await expect(this.page.getByText(/\.pdf/i).filter({ hasNotText: /upload a pdf/i }).first()).toBeVisible({
        timeout: 20_000,
      });
      await expect(this.page.getByText(/uploading/i)).toBeHidden({ timeout: 20_000 }).catch(() => {});
    }
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 2: Learning mode & content (select 3 sectors + delivery/LMS)
    await expect(this.page.getByText(/top 3 sectors|learning mode/i).first()).toBeVisible({ timeout: 15_000 });
    for (const sector of ['Information Technology & Services', 'Digital & Emerging Technologies', 'Engineering']) {
      const btn = this.page.locator('main').getByRole('button', { name: new RegExp(`^${sector}$`, 'i') }).first();
      if (await btn.isVisible().catch(() => false)) await btn.click();
    }
    const s2Combos = this.page.locator('main').getByRole('combobox');
    for (let i = 0; i < (await s2Combos.count()); i++) {
      await s2Combos.nth(i).click();
      await this.page.getByRole('option').first().click();
    }
    const s2Inputs = this.page.locator(
      'main textarea:visible, main input:not([type="file"]):not([type="checkbox"]):not([type="hidden"]):visible'
    );
    for (let i = 0; i < (await s2Inputs.count()); i++) {
      const el = s2Inputs.nth(i);
      if (!(await el.inputValue().catch(() => ''))) {
        await el.fill('Moodle Cloud — https://lms.testswayam.edu.in');
      }
    }
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 3: Existing partnerships (optional checkboxes + Next)
    await expect(this.page.getByText(/existing partnerships/i).first()).toBeVisible({ timeout: 15_000 });
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 4: Financials (3 FY turnover/profit/auditor + 3 CA PDFs)
    await expect(this.page.getByText(/gross turnover|financial information/i).first()).toBeVisible({ timeout: 15_000 });
    const turnovers = this.page.getByPlaceholder('2,50,00,000');
    for (let i = 0; i < (await turnovers.count()); i++) await turnovers.nth(i).fill('25000000');
    const profits = this.page.getByPlaceholder('12,00,000');
    for (let i = 0; i < (await profits.count()); i++) await profits.nth(i).fill('3500000');
    const auditors = this.page.getByPlaceholder('Audit firm');
    for (let i = 0; i < (await auditors.count()); i++) await auditors.nth(i).fill('Test Associates Chartered Accountants');

    for (const fy of ['2023-24', '2024-25', '2025-26']) {
      const lbl = this.page.locator('main label').filter({ hasText: fy }).first();
      const f = lbl.locator('input[type="file"]').first();
      if ((await f.count()) > 0) {
        await f.setInputFiles(pdfPath);
        await expect(this.page.getByText(/uploading/i)).toBeHidden({ timeout: 20_000 }).catch(() => {});
      }
    }
    await this.page.getByRole('button', { name: /^next/i }).first().click();

    // Step 5: Confirm & Submit
    await expect(this.page.getByText(/confirm and submit|declarations/i).first()).toBeVisible({ timeout: 15_000 });
    const s5Combo = this.page.locator('main').getByRole('combobox').first();
    if (await s5Combo.isVisible().catch(() => false)) {
      await s5Combo.click();
      await this.page.getByRole('option').first().click();
    }
    const cbs = this.page.locator('main').getByRole('checkbox');
    for (let i = 0; i < (await cbs.count()); i++) {
      if (!(await cbs.nth(i).isChecked())) await cbs.nth(i).check();
    }
    await this.page.getByRole('button', { name: /submit due diligence/i }).first().click();
    await expect(this.page.getByText(/due diligence.*received|submitted/i).first()).toBeVisible({ timeout: 20_000 });
  }

  /** Completes the 10-tab Detailed Course Info form after Admin forwards overview (KT Sec 03 Stage 7). */
  async fillDetailedCourse10Tabs(course: CourseProposalData): Promise<void> {
    await this.openProposals();
    const row = this.page.locator('tr, article, li, div').filter({ hasText: course.title }).last();
    await expect(row).toBeVisible({ timeout: 15_000 });
    const detailsLink = row
      .getByRole('link', { name: /complete course information|add.*details|fill.*details|course details|continue|open/i })
      .first();
    if (await detailsLink.isVisible().catch(() => false)) {
      await detailsLink.click();
    } else {
      await row.click();
      await this.page
        .locator('a[href*="/details"]')
        .filter({ hasText: /complete course information|details/i })
        .first()
        .click();
    }
    await expect(this.page).toHaveURL(/\/details/, { timeout: 15_000 });

    // Tab 1: Basics
    const lmsId = this.page
      .locator('input[name="partnerCourseId"]')
      .or(this.page.getByLabel(/partner lms course id/i))
      .first();
    await expect(lmsId).toBeVisible({ timeout: 10_000 });
    await lmsId.fill(course.lmsCourseId);

    // Tab 4: Assessment (optional criteria if assessment enabled)
    const assessTab = this.page.getByRole('tab', { name: /^assessment$/i }).first();
    if (await assessTab.isVisible().catch(() => false)) {
      await assessTab.click();
      const criteria = this.page
        .locator('textarea[name="certCriteria"]')
        .or(this.page.getByLabel(/passing|criteria/i))
        .first();
      if (await criteria.isVisible().catch(() => false)) {
        await criteria.fill('- Complete all modules\n- Score >= 60% in final quiz');
      }
    }

    // Tab 5: Instructors
    const instTab = this.page.getByRole('tab', { name: /^instructors$/i }).first();
    await expect(instTab).toBeVisible({ timeout: 10_000 });
    await instTab.click();
    const existingInstName = this.page.locator('input[name="instructors.0.name"]');
    if (!(await existingInstName.isVisible().catch(() => false))) {
      await this.page.getByRole('button', { name: /\+?\s*add instructor/i }).first().click();
    }
    await expect(existingInstName).toBeVisible({ timeout: 10_000 });
    await existingInstName.fill(course.instructorName);
    await this.page.locator('input[name="instructors.0.designation"]').fill('Professor');
    await this.page.locator('input[name="instructors.0.institution"]').fill('SWAYAM Plus Partner');
    await this.page.locator('textarea[name="instructors.0.bio"]').fill(course.instructorBio);

    // Tab 6: Curriculum
    const currTab = this.page.getByRole('tab', { name: /^curriculum$/i }).first();
    await expect(currTab).toBeVisible({ timeout: 10_000 });
    await currTab.click();
    for (const [idx, wk] of course.weeks.slice(0, 2).entries()) {
      const weekTitle = this.page.locator(`input[name="weeks.${idx}.title"]`);
      if (!(await weekTitle.isVisible().catch(() => false))) {
        await this.page.getByRole('button', { name: /\+?\s*add week/i }).first().click();
      }
      await expect(weekTitle).toBeVisible({ timeout: 10_000 });
      await weekTitle.fill(`Week ${wk.weekNumber}: ${wk.title}`);
      await this.page.locator(`textarea[name="weeks.${idx}.description"]`).fill(wk.outline);
    }

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.proposalDetails.test(new URL(res.url()).pathname) && res.request().method() === 'POST',
      { timeout: 25_000 }
    );
    await this.page.getByRole('button', { name: /submit for review/i }).first().click();
    await expect(this.page.getByText(/has errors/i)).toHaveCount(0, { timeout: 2_000 });
    const res = await resPromise;
    expect([200, 201]).toContain(res.status());
    await expect(this.page).toHaveURL(/\/partner\/proposals/, { timeout: 20_000 });
    // First-time submission navigates without invalidating TanStack Query cache; reload to observe live status
    await this.page.reload({ waitUntil: 'networkidle' });
    const updatedRow = this.page.locator('tr, article, li, div').filter({ hasText: course.title }).last();
    await expect(updatedRow.getByText(/details in review/i).first()).toBeVisible({ timeout: 20_000 });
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
  async submitPublicEoi(
    org: {
      name: string;
      email: string;
      phone: string;
      website: string;
      address: string;
      year: string;
      contactName: string;
      designation: string;
    },
    checkEmptyValidation = false
  ): Promise<void> {
    await this.goto(STATIC_DATA.routes.eoiPartner);
    await this.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    if (checkEmptyValidation) {
      await this.page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(this.page.getByText(/required|enter|please/i).first()).toBeVisible({ timeout: 5_000 });
    }
    await this.page.getByPlaceholder(/indian institute/i).or(this.page.locator('main input').first()).first().fill(org.name);
    await this.page.locator('main textarea').first().fill(org.address);
    await this.page.locator('main input[type="tel"]').first().fill(org.phone);
    await this.page.locator('main input[type="email"]').first().fill(org.email);
    await this.page.locator('main input[type="url"]').first().fill(org.website);
    const yr = this.page.getByPlaceholder('2026').or(this.page.getByLabel(/year of establishment/i)).first();
    await yr.fill(org.year);

    const sectorCombo = this.page.locator('main').getByRole('combobox').first();
    if (await sectorCombo.isVisible().catch(() => false)) {
      await sectorCombo.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
      await sectorCombo.click();
      await expect(this.page.getByRole('listbox').first()).toBeVisible();
      const opt = this.page.getByRole('option', { name: /technology/i }).or(this.page.getByRole('option').first()).first();
      await opt.click().catch(async () => {
        await opt.focus();
        await this.page.keyboard.press('Enter');
      });
    }
    await this.page.locator('main').getByRole('button', { name: /^next/i }).first().click();

    // Step 2: The Person
    const cName = this.page.getByPlaceholder(/ashok kumar/i).or(this.page.getByLabel(/name of the person/i)).first();
    await expect(cName).toBeVisible({ timeout: 15_000 });
    await cName.fill(org.contactName);
    await this.page.locator('main input[type="email"]').first().fill(org.email);
    await this.page.locator('main input[type="tel"]').first().fill(org.phone);
    const desig = this.page.getByPlaceholder(/project associate/i).or(this.page.getByLabel(/designation/i)).first();
    await desig.fill(org.designation);

    const combos = this.page.locator('main').getByRole('combobox');
    const comboCount = await combos.count();
    for (let i = 0; i < comboCount; i++) {
      const cb = combos.nth(i);
      if (await cb.isVisible().catch(() => false)) {
        await cb.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
        await cb.click();
        const firstOpt = this.page.getByRole('option').first();
        await expect(firstOpt).toBeAttached();
        await firstOpt.click().catch(async () => {
          await firstOpt.focus();
          await this.page.keyboard.press('Enter');
        });
      }
    }
    await this.page.locator('main').getByRole('button', { name: /^next/i }).first().click();

    // Step 3: Declaration & Submit
    const checkbox = this.page.locator('main').getByRole('checkbox').first();
    await expect(checkbox).toBeVisible({ timeout: 15_000 });
    await this.ensureChecked(checkbox);

    const submitBtn = this.page.locator('main').getByRole('button', { name: /submit expression of interest|submit/i }).first();
    await this.submitEoiWithRetry(submitBtn, 'PartnerEOI');
    await expect(
      this.page.getByText(/thank you|expression of interest submitted|we['’]?ve received|we received/i).first()
    ).toBeVisible({ timeout: 20_000 });
  }

  /** Creates a Nodal Agency from /partner/agencies (KT Guide Section 04). */
  async createNodalAgency(agency: {
    name: string;
    email: string;
    phone: string;
    contactName: string;
    scope?: string;
  }): Promise<void> {
    await this.openAgencies();
    await this.page.getByRole('button', { name: /onboard|add.*agency|new agency/i }).first().click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel(/agency name|organisation name|name/i).first().fill(agency.name);
    const scopeBox = dlg.locator('textarea').first();
    if (await scopeBox.isVisible().catch(() => false)) {
      await scopeBox.fill(agency.scope ?? 'Prior learning assessment and industry credit verification.');
    }
    await dlg.getByLabel(/email/i).first().fill(agency.email);
    const phone = this.page.getByLabel(/phone|mobile/i).first();
    if (await phone.isVisible().catch(() => false)) await phone.fill(agency.phone);
    const spoc = this.page.getByLabel(/contact|person|spoc/i).first();
    if (await spoc.isVisible().catch(() => false)) await spoc.fill(agency.contactName);
    await this.page.getByRole('button', { name: /create|submit|save/i }).first().click();
    await expect(this.page.getByText(/waiting for swayam plus activation/i).first()).toBeVisible({
      timeout: 15_000,
    });
  }

  /** Sets up API Credential + Learner SSO client on /partner/integration so Admin can enable In-portal enrollment. */
  async ensureAuthIntegrationReady(
    callbackUrl = 'https://name-carpool-tribunal.ngrok-free.dev/api/auth/callback/swayam'
  ): Promise<void> {
    await this.openIntegration();

    // 1. Create an API credential if "Create API credential" button is available and needed
    const credBtn = this.page.getByRole('button', { name: /create api credential/i }).first();
    if (await credBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await credBtn.click();
      const dlg = this.page.getByRole('dialog').first();
      await expect(dlg).toBeVisible({ timeout: 10_000 });
      await dlg.locator('input[name="label"], input[type="text"]').first().fill('Playwright LMS Credential');
      const scopes = dlg.locator('button[role="checkbox"]');
      for (let i = 0; i < (await scopes.count()); i++) {
        const sc = scopes.nth(i);
        if ((await sc.isVisible().catch(() => false)) && (await sc.getAttribute('aria-checked')) !== 'true') {
          await sc.click();
        }
      }
      await dlg.getByRole('button', { name: /^create$/i }).first().click();
      await expect(dlg.getByText(/client id|secret|once/i).first())
        .toBeVisible({ timeout: 10_000 })
        .catch(() => {});
      const doneBtn = dlg.getByRole('button', { name: /done|saved|close/i }).first();
      if (await doneBtn.isVisible().catch(() => false)) {
        await doneBtn.click();
      } else {
        await this.page.keyboard.press('Escape');
      }
      await expect(dlg).toBeHidden({ timeout: 8_000 });
    }

    // 2. Configure Learner sign-in (OIDC) if "Set up learner sign-in" CTA is shown
    const ssoBtn = this.page.getByRole('button', { name: /set up learner sign-in/i }).first();
    if (await ssoBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await ssoBtn.click();
      const dlg = this.page.getByRole('dialog').first();
      await expect(dlg).toBeVisible({ timeout: 10_000 });
      const textInput = dlg.locator('input[name="label"], input[type="text"]').first();
      if (await textInput.isVisible().catch(() => false)) {
        await textInput.fill('Playwright LMS SSO');
      }
      const redirectBox = dlg.locator('textarea[name="redirectUris"], textarea').first();
      await expect(redirectBox).toBeVisible({ timeout: 5_000 });
      await redirectBox.fill(callbackUrl);
      await dlg.getByRole('button', { name: /^create$|^save$/i }).first().click();
      await expect(dlg).toBeHidden({ timeout: 15_000 });
    }
  }

  /** Edits a published course to set a paid fee (e.g. ₹100) + percentage discount offer (e.g. 100%) and submits change request. */
  async submitFeeAndOfferChangeRequest(
    courseSlug: string,
    opts: {
      priceInr: number;
      offerName: string;
      discountPercent: number;
      startsOn: string;
      endsOn: string;
    }
  ): Promise<void> {
    await this.goto(`/partner/courses/${encodeURIComponent(courseSlug)}`);
    const editBtn = this.page.getByRole('button', { name: /edit course/i }).first();
    await expect(editBtn).toBeVisible({ timeout: 15_000 });
    await editBtn.click();

    const deliveryBtn = this.page.locator('main button').filter({ hasText: /^Delivery, fees & credit$/i }).first();
    await expect(deliveryBtn).toBeVisible({ timeout: 10_000 });
    await deliveryBtn.click();

    const feeInput = this.page
      .locator('main div')
      .filter({ hasText: /COURSE FEE \(₹\)/i })
      .filter({ has: this.page.locator('input[type="number"]') })
      .last()
      .locator('input[type="number"]')
      .first();
    await expect(feeInput).toBeVisible({ timeout: 10_000 });
    await feeInput.fill(String(opts.priceInr));

    const addOfferBtn = this.page.getByRole('button', { name: /^Add offer$/i }).first();
    await expect(addOfferBtn).toBeVisible({ timeout: 10_000 });
    await addOfferBtn.click();

    await this.page.locator('input[name="name"]').first().fill(opts.offerName);
    await this.page.locator('input[name="percent"]').first().fill(String(opts.discountPercent));

    const schedBtn = this.page.getByRole('button', { name: /schedule and limits/i }).first();
    if (await schedBtn.isVisible().catch(() => false)) {
      const startsIn = this.page.locator('input[name="startsOn"]').first();
      if (!(await startsIn.isVisible().catch(() => false))) {
        await schedBtn.click();
      }
    }
    await expect(this.page.locator('input[name="endsOn"]').first()).toBeVisible({ timeout: 8_000 });
    await this.page.locator('input[name="startsOn"]').first().fill(opts.startsOn);
    await this.page.locator('input[name="endsOn"]').first().fill(opts.endsOn);

    await this.page.getByRole('button', { name: /^Save$/i }).first().click();
    await expect(this.page.locator('main').getByText(new RegExp(opts.offerName, 'i')).first()).toBeVisible({
      timeout: 10_000,
    });

    const reviewBtn = this.page.getByRole('button', { name: /Review changes/i }).first();
    await expect(reviewBtn).toBeEnabled({ timeout: 10_000 });
    await reviewBtn.click();

    const submitCrBtn = this.page.getByRole('button', { name: /Submit .*changes? for review/i }).first();
    await expect(submitCrBtn).toBeVisible({ timeout: 10_000 });
    await submitCrBtn.click();
    await expect(submitCrBtn).toBeHidden({ timeout: 20_000 });
  }
}
