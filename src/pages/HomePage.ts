import { expect, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

export class HomePage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async open(): Promise<void> {
    await this.goto(STATIC_DATA.routes.home);
    await expect(this.page).toHaveTitle(/SWAYAM Plus/i);
  }

  async expectCoreElementsVisible(): Promise<void> {
    await expect(this.header.coursesLink).toBeVisible();
    await expect(this.header.internshipsLink).toBeVisible();
    await this.footer.expectVisible();
  }
}
