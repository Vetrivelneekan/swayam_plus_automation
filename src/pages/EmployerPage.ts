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
}
