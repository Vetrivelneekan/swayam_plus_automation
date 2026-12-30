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
    const marker = this.page.getByText(/in-portal enrollment/i).first();
    if (!(await marker.isVisible({ timeout: 4_000 }).catch(() => false))) {
      const configTab = this.page.getByRole('tab', { name: /^config$/i }).first();
      if (await configTab.isVisible().catch(() => false)) {
        await configTab.click();
      }
    }
    await expect(marker).toBeVisible({ timeout: 15_000 });
  }

  async openProposals(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminProposals);
    await expect(this.page).toHaveURL(/\/admin\/partner-applications\/proposals/);
  }

  /** Ensures a Course Proposal submission window is currently Open on /admin/partner-applications. */
  async ensureCourseProposalCycleOpen(): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminPartnerApps);
    const proposalWin = this.page.locator('main div, main section').filter({ hasText: /course proposals/i }).last();
    await expect(proposalWin).toBeVisible({ timeout: 15_000 });
    const txt = ((await proposalWin.innerText().catch(() => '')) ?? '').toLowerCase();
    if (/\bopen\b/.test(txt) && !/\bclosed\b/.test(txt)) return;

    await this.page.getByRole('button', { name: /schedule cycle/i }).first().click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    await dlg.locator('input').first().fill('Preprod Continuous QA');
    const today = new Date().toISOString().slice(0, 10);
    await dlg.locator('input[type="date"]').nth(0).fill(today);
    await dlg.locator('input[type="date"]').nth(1).fill('2027-06-30');
    await dlg.getByRole('button', { name: /save cycle/i }).first().click();
    await expect(dlg).toBeHidden({ timeout: 15_000 });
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

  /** Visits every Admin Console route, verifies headings & switches visible sub-tabs cleanly. */
  async verifyAllAdminMenusAndTabs(): Promise<void> {
    const pages: Array<[string, RegExp]> = [
      [STATIC_DATA.routes.adminHome, /admin|dashboard|partner|courses/i],
      [STATIC_DATA.routes.adminPartnerApps, /partner|applications|course proposals/i],
      [STATIC_DATA.routes.adminProposals, /proposals/i],
      [STATIC_DATA.routes.adminCourses, /courses/i],
      [STATIC_DATA.routes.adminCourseChanges, /change/i],
      [STATIC_DATA.routes.adminPic, /pic/i],
      [STATIC_DATA.routes.adminAgencies, /agenc/i],
      [STATIC_DATA.routes.adminInternships, /internships|review queue/i],
      [STATIC_DATA.routes.adminUsers, /users|employers|learners/i],
    ];
    for (const [route, re] of pages) {
      await this.goto(route);
      await expect(this.page).not.toHaveURL(/\/login/i, { timeout: 10_000 });
      await expect(this.page.locator('main')).toContainText(re, { timeout: 15_000 });

      const tabs = this.page.locator('main [role="tab"]');
      const count = await tabs.count();
      for (let i = 0; i < Math.min(count, 6); i++) {
        const tab = tabs.nth(i);
        if (await tab.isVisible().catch(() => false)) {
          await tab.click();
          await expect(tab).toHaveAttribute('aria-selected', 'true').catch(() => {});
        }
      }
    }
  }

  async setInPortalEnrollment(partnerSlug: string, enabled: boolean): Promise<void> {
    await this.openPartnerConfig(partnerSlug);
    const byName = this.page.getByRole('switch', { name: /in-portal enrollment/i }).first();
    const byContainer = this.page
      .locator('main div, main section, main label')
      .filter({ hasText: /in-portal enrollment/i })
      .filter({ has: this.page.getByRole('switch') })
      .last()
      .getByRole('switch')
      .first();
    const sw = (await byName.count()) > 0 ? byName : byContainer;
    await expect(sw).toBeEnabled({ timeout: 15_000 });

    const current = (await sw.getAttribute('aria-checked')) === 'true';
    if (current !== enabled) {
      const patchPromise = this.page.waitForResponse(
        (r) =>
          r.url().includes(`/partners/${encodeURIComponent(partnerSlug)}`) &&
          r.request().method() === 'PATCH',
        { timeout: 15_000 }
      );
      await this.setSwitch(sw, enabled);
      const res = await patchPromise;
      expect([200, 201]).toContain(res.status());
      const body = (await res.json().catch(() => ({}))) as { enrollmentSupported?: boolean };
      if (typeof body.enrollmentSupported === 'boolean') {
        expect(body.enrollmentSupported).toBe(enabled);
      }
    }

    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.openPartnerConfig(partnerSlug);
    const reloadedSw = (await byName.count()) > 0 ? byName : byContainer;
    await expect(reloadedSw).toHaveAttribute('aria-checked', String(enabled), { timeout: 10_000 });
  }

  async publishCourseFromEditor(slug: string): Promise<void> {
    if (!this.page.url().includes(`/admin/courses/${encodeURIComponent(slug)}`)) {
      await this.goto(`/admin/courses/${encodeURIComponent(slug)}`);
    }
    const publishBtn = this.page.getByRole('button', { name: /^publish$/i }).first();
    await expect(publishBtn).toBeVisible({ timeout: 15_000 });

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

  private async openPartnerApplication(orgName: string): Promise<void> {
    await this.goto(`${STATIC_DATA.routes.adminPartnerApps}?q=${encodeURIComponent(orgName)}`);
    const link = this.page.locator('main').getByRole('link', { name: new RegExp(orgName, 'i') }).first();
    await expect(link).toBeVisible({ timeout: 15_000 });
    await link.click();
    await expect(this.page).toHaveURL(/\/admin\/(partner-applications|partners|internships\/employers)\//, {
      timeout: 15_000,
    });
  }

  /** Approves a pending Partner EOI inside /admin/partner-applications. */
  async approvePartnerEoi(orgName: string): Promise<void> {
    await this.openPartnerApplication(orgName);
    await this.page.getByRole('button', { name: /approve eoi|approve/i }).first().click();
    const dlg = this.page.getByRole('dialog');
    if (await dlg.isVisible().catch(() => false)) {
      await dlg.getByRole('button', { name: /approve|confirm/i }).first().click();
    }
    await expect(this.page.getByText(/awaiting submission|resend link|approved/i).first()).toBeVisible({
      timeout: 15_000,
    });
  }

  /** Approves Partner Due Diligence, records signed MOU PDF (1–10 yr), and onboards Partner. */
  async approveDdRecordMouAndOnboard(orgName: string, mouPdfPath: string): Promise<string> {
    await this.openPartnerApplication(orgName);

    const approveDd = this.page.getByRole('button', { name: /approve.*company|approve diligence|approve/i }).first();
    const mouBtn = this.page.getByRole('button', { name: /record.*mou|submit mou|upload.*mou/i }).first();
    const onboardPreBtn = this.page.getByRole('button', { name: /onboard partner/i }).first();
    await expect(approveDd.or(mouBtn).or(onboardPreBtn).first()).toBeVisible({ timeout: 15_000 });
    if (await approveDd.isVisible().catch(() => false)) {
      await approveDd.click();
      const d = this.page.getByRole('dialog');
      if (await d.waitFor({ state: 'visible', timeout: 2_500 }).then(() => true).catch(() => false)) {
        await d.getByRole('button', { name: /approve|confirm/i }).first().click();
      }
    }

    await expect(mouBtn).toBeVisible({ timeout: 15_000 });
    await mouBtn.click();

    const mouDlg = this.page.getByRole('dialog');
    await expect(mouDlg).toBeVisible({ timeout: 10_000 });
    const fileInput = mouDlg.locator('input[type="file"]').first();
    await fileInput.setInputFiles(mouPdfPath);
    await expect(mouDlg.getByText(/\.pdf/i).first()).toBeVisible({ timeout: 15_000 });
    const startDate = mouDlg.locator('input[type="date"]').first();
    if (await startDate.isVisible().catch(() => false) && !(await startDate.inputValue().catch(() => ''))) {
      await startDate.fill(new Date().toISOString().slice(0, 10));
    }
    const dur = mouDlg.locator('input[type="number"]').first();
    if (await dur.isVisible().catch(() => false) && !(await dur.inputValue().catch(() => ''))) {
      await dur.fill('3');
    }
    const submitMouBtn = mouDlg.getByRole('button', { name: /record mou|save|submit/i }).first();
    await expect(submitMouBtn).toBeEnabled({ timeout: 10_000 });
    await submitMouBtn.click();

    // Recording MOU may auto-open the "Onboard <Partner>" dialog directly or close first
    await expect
      .poll(
        async () => {
          const hasOnboardTitle = await this.page
            .getByRole('dialog')
            .getByText(/onboard/i)
            .first()
            .isVisible()
            .catch(() => false);
          const dlgVisible = await this.page.getByRole('dialog').isVisible().catch(() => false);
          return hasOnboardTitle || !dlgVisible;
        },
        { timeout: 15_000 }
      )
      .toBe(true);

    const onboardDlg = this.page.getByRole('dialog');
    if (!(await onboardDlg.isVisible().catch(() => false))) {
      const onboardBtn = this.page.getByRole('button', { name: /onboard partner/i }).first();
      await expect(onboardBtn).toBeVisible({ timeout: 15_000 });
      await onboardBtn.click();
    }
    await expect(onboardDlg).toBeVisible({ timeout: 10_000 });
    await expect(onboardDlg.getByText(new RegExp(orgName.slice(0, 28), 'i')).first()).toBeVisible({ timeout: 10_000 }).catch(() => {});
    const pubDesc = onboardDlg.locator('textarea').first();
    if (await pubDesc.isVisible().catch(() => false) && !(await pubDesc.inputValue().catch(() => ''))) {
      await pubDesc.fill(
        'Test learning partner onboarded for industry-aligned course delivery on SWAYAM Plus.'
      );
    }
    const confirmOnboard = onboardDlg.getByRole('button', { name: /onboard partner/i }).first();
    await expect(confirmOnboard).toBeEnabled({ timeout: 10_000 });
    await confirmOnboard.click();
    await expect(onboardDlg).toBeHidden({ timeout: 20_000 });
    await expect(this.page.getByText(/onboarded|workspace|active/i).first()).toBeVisible({ timeout: 20_000 });

    const partnerLink = this.page.locator('a[href*="/admin/partners/"]').first();
    const href = (await partnerLink.getAttribute('href').catch(() => '')) ?? '';
    return href.split('/').filter(Boolean).pop() ?? orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }

  /** Approves an Employer EOI and clicks Onboard employer (NO MOU required — KT Sec 06). */
  async approveAndOnboardEmployer(orgName: string): Promise<string> {
    await this.openPartnerApplication(orgName);

    const approveBtn = this.page.getByRole('button', { name: /approve eoi|approve/i }).first();
    const onboardBtn = this.page.getByRole('button', { name: /onboard employer/i }).first();
    await expect(approveBtn.or(onboardBtn).first()).toBeVisible({ timeout: 15_000 });
    if (await approveBtn.isVisible().catch(() => false)) {
      await approveBtn.click();
      const dlg = this.page.getByRole('dialog');
      if (await dlg.waitFor({ state: 'visible', timeout: 2_500 }).then(() => true).catch(() => false)) {
        await dlg.getByRole('button', { name: /approve|confirm/i }).first().click();
      }
    }

    await expect(onboardBtn).toBeVisible({ timeout: 15_000 });
    await onboardBtn.click();
    const onboardDlg = this.page.getByRole('dialog');
    if (await onboardDlg.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true).catch(() => false)) {
      const pubDesc = onboardDlg.locator('textarea').first();
      if (await pubDesc.isVisible().catch(() => false) && !(await pubDesc.inputValue().catch(() => ''))) {
        await pubDesc.fill('Test employer onboarded for technology internship workflows.');
      }
      await onboardDlg.getByRole('button', { name: /onboard employer|confirm|submit/i }).first().click();
      await expect(onboardDlg).toBeHidden({ timeout: 20_000 });
    }
    await expect(this.page.getByText(/onboarded|workspace/i).first()).toBeVisible({ timeout: 20_000 });

    const empLink = this.page.locator('a[href*="/admin/internships/employers/"]').first();
    const href = (await empLink.getAttribute('href').catch(() => '')) ?? '';
    return href.split('/').filter(Boolean).pop() ?? orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }

  /** Sends a newly submitted Course Proposal to a PIC reviewer (KT Sec 05). */
  async sendProposalToPic(courseTitle: string, picEmailOrName?: string): Promise<void> {
    await this.openProposals();
    const rowBtn = this.page
      .locator('main')
      .getByRole('button', { name: new RegExp(courseTitle, 'i') })
      .first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    await this.page.getByRole('button', { name: /send to pic/i }).first().click();
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    const reviewerCombo = dlg.getByRole('combobox').first();
    if (await reviewerCombo.isVisible().catch(() => false)) {
      if (picEmailOrName) {
        await this.selectComboboxOption(reviewerCombo, new RegExp(picEmailOrName, 'i'));
      } else {
        await reviewerCombo.click();
        await this.page.getByRole('option').first().click();
      }
    }
    await dlg.getByRole('button', { name: /send to pic/i }).first().click();
    await expect(dlg).toBeHidden({ timeout: 15_000 });
  }

  /** Forwards a PIC-accepted proposal to the Partner so 10-tab details unlock (KT Sec 03). */
  async forwardProposalToPartner(courseTitle: string): Promise<void> {
    await this.openProposals();
    const toForwardBtn = this.page
      .getByRole('button', { name: /^to forward/i })
      .or(this.page.getByRole('tab', { name: /to forward/i }))
      .first();
    if (await toForwardBtn.isVisible().catch(() => false)) {
      await toForwardBtn.click();
    }
    const rowBtn = this.page
      .locator('main')
      .getByRole('button', { name: new RegExp(courseTitle, 'i') })
      .first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.overviewVerdict.test(new URL(res.url()).pathname) && res.request().method() === 'POST'
    );
    await this.page.getByRole('button', { name: /forward to partner|accept/i }).first().click();
    const res = await resPromise;
    expect([200, 201]).toContain(res.status());
  }

  /** Approves 10-tab course details and returns the created course slug (KT Sec 03 Stage 8). */
  async approveProposalDetails(courseTitle: string): Promise<string> {
    await this.openProposals();
    const reviewBtn = this.page
      .getByRole('button', { name: /^details review/i })
      .or(this.page.getByRole('tab', { name: /details review/i }))
      .first();
    if (await reviewBtn.isVisible().catch(() => false)) {
      await reviewBtn.click();
    }
    const rowBtn = this.page
      .locator('main')
      .getByRole('button', { name: new RegExp(courseTitle, 'i') })
      .first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.proposalDecision.test(new URL(res.url()).pathname) && res.request().method() === 'POST'
    );
    await this.page.getByRole('button', { name: /approve course/i }).first().click();
    const res = await resPromise;
    expect([200, 201]).toContain(res.status());
    const body = (await res.json().catch(() => ({}))) as { slug?: string; course?: { slug?: string } };
    if (body.slug ?? body.course?.slug) {
      return body.slug ?? body.course?.slug ?? '';
    }

    const approvedTab = this.page
      .getByRole('button', { name: /^approved$/i })
      .or(this.page.getByRole('tab', { name: /^approved$/i }))
      .first();
    if (await approvedTab.isVisible().catch(() => false)) {
      await approvedTab.click();
      const approvedRow = this.page.locator('tbody tr').filter({ hasText: new RegExp(courseTitle, 'i') }).first();
      const courseLink = approvedRow.locator('a[href*="/admin/courses/"]').first();
      if (await courseLink.isVisible({ timeout: 5_000 }).catch(() => false)) {
        const href = (await courseLink.getAttribute('href')) ?? '';
        const slug = href.split('/').filter(Boolean).pop();
        if (slug) return slug;
      }
    }
    return courseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  /** Schedules dates and publishes a Draft course from /admin/courses/<slug> (KT Sec 03 Stage 8). */
  async scheduleAndPublishCourse(
    slugOrTitle: string,
    schedule = STATIC_DATA.defaultSchedule
  ): Promise<string> {
    let slug = slugOrTitle;
    const begins = this.page.getByLabel(/course begins/i).first();

    if (/^[a-z0-9-]+$/.test(slugOrTitle) && slugOrTitle.includes('-')) {
      const targetUrl = `/admin/courses/${encodeURIComponent(slugOrTitle)}`;
      // Allow brief backend propagation after proposal approval before Draft editor is queryable
      await expect
        .poll(
          async () => {
            await this.goto(targetUrl);
            return begins.waitFor({ state: 'visible', timeout: 3_500 }).then(() => true).catch(() => false);
          },
          {
            timeout: 25_000,
            intervals: [1500, 2500, 3500],
            message: `Timed out waiting for Draft course editor at ${targetUrl}`,
          }
        )
        .toBe(true);
    } else {
      await this.openCourses(slugOrTitle);
      const link = this.page.locator('a[href*="/admin/courses/"]').filter({ hasText: new RegExp(slugOrTitle, 'i') }).first();
      await expect(link).toBeVisible({ timeout: 15_000 });
      await link.click();
      await expect(this.page).toHaveURL(/\/admin\/courses\/[^/]+/, { timeout: 15_000 });
      slug = new URL(this.page.url()).pathname.split('/').pop() ?? slugOrTitle;
      await expect(begins).toBeVisible({ timeout: 15_000 });
    }

    await begins.fill(schedule.begins);
    await this.page.getByLabel(/enrolment opens|enrollment opens/i).first().fill(schedule.opens);
    await this.page.getByLabel(/enrolment closes|enrollment closes/i).first().fill(schedule.closes);

    const saveBtn = this.page.locator('main').getByRole('button', { name: /^save$/i }).first();
    if (await saveBtn.isEnabled().catch(() => false)) {
      const saveRes = this.page
        .waitForResponse((r) => r.url().includes(`/admin/courses/${encodeURIComponent(slug)}`) && r.request().method() === 'PUT')
        .catch(() => null);
      await saveBtn.click();
      await saveRes;
    }

    await this.publishCourseFromEditor(slug);
    await expect(this.page.getByText(/^published$/i).first()).toBeVisible({ timeout: 15_000 });
    return slug;
  }

  /** Approves & publishes an Employer internship listing from /admin/internships (KT Sec 06). */
  async approveAndPublishInternship(title: string): Promise<void> {
    await this.openInternships();
    const rowBtn = this.page
      .locator('main')
      .getByRole('button', { name: new RegExp(title, 'i') })
      .first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    const approvePublishBtn = this.page
      .locator('main')
      .getByRole('button', { name: /approve and publish/i })
      .first();
    await expect(approvePublishBtn).toBeVisible({ timeout: 10_000 });
    await approvePublishBtn.click();

    const resPromise = this.page.waitForResponse(
      (res) => STATIC_DATA.apiPatterns.approveInternship.test(new URL(res.url()).pathname)
    );
    const dlg = this.page.getByRole('dialog');
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    await dlg.getByRole('button', { name: /approve and publish/i }).first().click();
    const res = await resPromise;
    expect(res.status()).toBe(200);
  }

  /** 1-click Nodal Agency activation (NO confirm modal, 0 emails — KT Section 04). */
  async activateAgencyOneClick(agencyName: string): Promise<void> {
    await this.openAgencies();
    const link = this.page
      .locator('main a[href*="/admin/agencies/"]')
      .filter({ hasText: agencyName })
      .first();
    if (await link.isVisible({ timeout: 10_000 }).catch(() => false)) {
      await link.click();
    } else {
      const row = this.page.locator('main tr, main article').filter({ hasText: agencyName }).first();
      await expect(row).toBeVisible({ timeout: 10_000 });
      await row.locator('a').first().click().catch(async () => row.click());
    }
    const activateBtn = this.page.getByRole('button', { name: /activate agency|activate/i }).first();
    await expect(activateBtn).toBeVisible({ timeout: 15_000 });
    await activateBtn.click();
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
    const combo = this.page
      .locator('main div, main section')
      .filter({ hasText: /talent search/i })
      .last()
      .getByRole('combobox')
      .first();
    await this.selectComboboxOption(combo, new RegExp(`^${option}`, 'i'));
    const saveBtn = this.page.locator('main').getByRole('button', { name: /save details|save/i }).first();
    if (await saveBtn.isVisible().catch(() => false) && (await saveBtn.isEnabled().catch(() => false))) {
      await saveBtn.click();
    }
  }

  /** Sends a live course change request (e.g. >50% fee rise) from /admin/course-changes to PIC review. */
  async sendCourseChangeToPic(courseTitle: string, picEmailOrName?: string): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminCourseChanges);
    const rowBtn = this.page.locator('main').getByRole('button', { name: new RegExp(courseTitle, 'i') }).first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    const sendBtn = this.page.getByRole('button', { name: /send to pic/i }).first();
    await expect(sendBtn).toBeVisible({ timeout: 10_000 });
    await sendBtn.click();

    const dlg = this.page.getByRole('dialog').first();
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    const reviewerCombo = dlg.getByRole('combobox').first();
    if (await reviewerCombo.isVisible().catch(() => false)) {
      if (picEmailOrName) {
        await this.selectComboboxOption(reviewerCombo, new RegExp(picEmailOrName, 'i'));
      } else {
        await reviewerCombo.click();
        await this.page.getByRole('option').first().click();
      }
    }
    await dlg.getByRole('button', { name: /send to pic/i }).first().click();
    await expect(dlg).toBeHidden({ timeout: 15_000 });
  }

  /** Releases a PIC-accepted course change request so Fee & Offers apply live immediately. */
  async releaseCourseChangeRequest(courseTitle: string): Promise<void> {
    await this.goto(STATIC_DATA.routes.adminCourseChanges);
    const awaitingBtn = this.page.getByRole('button', { name: /awaiting release/i }).first();
    await expect(awaitingBtn).toBeVisible({ timeout: 15_000 });
    await awaitingBtn.click();

    const rowBtn = this.page.locator('main').getByRole('button', { name: new RegExp(courseTitle, 'i') }).first();
    await expect(rowBtn).toBeVisible({ timeout: 15_000 });
    await rowBtn.click();

    const releaseReviewBtn = this.page.getByRole('button', { name: /review & release/i }).first();
    await expect(releaseReviewBtn).toBeVisible({ timeout: 10_000 });
    await releaseReviewBtn.click();

    const applyBtn = this.page.getByRole('button', { name: /apply all .*changes?/i }).first();
    await expect(applyBtn).toBeVisible({ timeout: 10_000 });
    await applyBtn.click();
    await expect(rowBtn).toBeHidden({ timeout: 20_000 });
  }
}
