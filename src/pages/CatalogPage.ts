import { expect, type Locator, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { BasePage } from './BasePage';

export class CatalogPage extends BasePage {
  readonly searchInput: Locator;

  constructor(page: Page) {
    super(page);
    this.searchInput = page
      .getByRole('searchbox')
      .or(page.locator('input[type="search"], input[placeholder*="search" i]'))
      .first();
  }

  async open(query?: string): Promise<void> {
    const url = query
      ? `${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(query)}`
      : STATIC_DATA.routes.catalog;
    await this.goto(url);
    await expect(this.page).toHaveURL(/\/catalog/);
  }

  /** Uses direct query navigation or debounce-safe anchor waiting instead of fixed sleeps. */
  async searchFor(query: string): Promise<void> {
    await this.goto(`${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(query)}`);
    await expect(this.page.getByText(new RegExp(query, 'i')).first()).toBeVisible();
  }

  courseCardLink(titleOrSlug: string | RegExp): Locator {
    if (typeof titleOrSlug === 'string' && !titleOrSlug.includes(' ')) {
      return this.page.locator(`a[href*="/courses/${titleOrSlug}"]`).first();
    }
    return this.page.getByRole('link', { name: titleOrSlug }).first();
  }

  async openCourseByTitle(title: string): Promise<void> {
    const link = this.page.getByRole('link', { name: new RegExp(title, 'i') }).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(this.page).toHaveURL(/\/courses\//);
  }

  async filterFreeCourses(): Promise<void> {
    const priceAccordion = this.page.getByRole('button', { name: /price/i }).first();
    if (await priceAccordion.isVisible().catch(() => false)) {
      const expanded = await priceAccordion.getAttribute('aria-expanded');
      if (expanded === 'false') await priceAccordion.click();
    }
    const freeCheckbox = this.page.getByRole('checkbox', { name: /free/i }).first();
    if (await freeCheckbox.isVisible().catch(() => false)) {
      await freeCheckbox.check();
    }
  }

  async expectResultsCountAtLeast(minCount: number): Promise<void> {
    await expect
      .poll(async () => this.page.locator('a[href*="/courses/"]').count(), {
        timeout: 15_000,
      })
      .toBeGreaterThanOrEqual(minCount);
  }
}
