import { expect, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

export class PicPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openConsole(): Promise<void> {
    await this.goto(STATIC_DATA.routes.picHome);
    await expect(this.page).toHaveURL(/\/pic/);
  }

  async acceptAssignedProposal(courseTitle: string, note = 'Verified by Playwright automation.'): Promise<void> {
    await this.openConsole();
    const card = this.page.locator('article, section, div').filter({ hasText: courseTitle }).first();
    await expect(card).toBeVisible();
    const noteBox = card.getByRole('textbox').first();
    if (await noteBox.isVisible().catch(() => false)) {
      await noteBox.fill(note);
    }
    // PIC Accept fires immediately with NO confirm modal and 0 emails.
    await card.getByRole('button', { name: /^accept$/i }).click();
    await expect(this.page.getByText(/accepted by pic/i).first()).toBeVisible();
  }
}
