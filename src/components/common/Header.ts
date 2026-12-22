import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Common Header component shared across SWAYAM Plus portals.
 * Applies preprod automation rules:
 * - Always pass { exact: true } on short avatar buttons (e.g. "GG" collides with "Toggle theme").
 * - Run desktop tests at 1920x1080 so Search doesn't occlude Payments / Integration / Agency Portal.
 */
export class Header {
  readonly searchInput: Locator;
  readonly coursesLink: Locator;
  readonly internshipsLink: Locator;

  constructor(private readonly page: Page) {
    this.searchInput = page.getByRole('searchbox').or(page.getByPlaceholder(/search/i)).first();
    this.coursesLink = page.getByRole('link', { name: /courses/i }).first();
    this.internshipsLink = page.getByRole('link', { name: /internships/i }).first();
  }

  async searchCatalog(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await this.searchInput.press('Enter');
    await expect(this.page).toHaveURL(/\/catalog/);
  }

  /** Opens avatar menu using exact text matching to avoid colliding with "Toggle theme". */
  async openAvatarMenu(initials: string): Promise<void> {
    await this.page.getByRole('button', { name: initials, exact: true }).click();
  }

  async logoutByInitials(initials: string): Promise<void> {
    await this.openAvatarMenu(initials);
    await this.page.getByRole('menuitem', { name: /logout|sign out/i }).or(
      this.page.getByRole('button', { name: /logout|sign out/i })
    ).click();
    await expect(this.page).toHaveURL(/\/(login|$)/);
  }
}
