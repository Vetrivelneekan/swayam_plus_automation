import { expect, type Locator, type Page } from '@playwright/test';

/** Common Footer component shared across SWAYAM Plus public pages. */
export class Footer {
  readonly root: Locator;

  constructor(page: Page) {
    this.root = page.locator('footer').first();
  }

  async expectVisible(): Promise<void> {
    await expect(this.root).toBeVisible();
  }

  link(name: string | RegExp): Locator {
    return this.root.getByRole('link', { name });
  }
}
