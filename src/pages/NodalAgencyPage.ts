import { expect, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

export class NodalAgencyPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openOverview(): Promise<void> {
    await this.goto(STATIC_DATA.routes.agencyHome);
    await expect(this.page).toHaveURL(/\/agency/);
  }

  async openExemptionRequests(): Promise<void> {
    await this.goto(STATIC_DATA.routes.agencyRequests);
    await expect(this.page).toHaveURL(/\/agency\/requests/);
  }

  async openEnrollmentReviews(): Promise<void> {
    await this.goto(STATIC_DATA.routes.agencyReviews);
    await expect(this.page).toHaveURL(/\/agency\/reviews/);
  }
}
