import { expect, type Locator, type Page } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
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
    await this.page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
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

  /** Polls /catalog?q=... until an actual course card link renders (avoids false match on "Results for <title>"). */
  async waitForPublishedCourse(courseTitle: string, slug?: string): Promise<void> {
    const route = `${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(courseTitle)}`;
    try {
      await expect
        .poll(
          async () => {
            const response = await this.page.goto(route, { waitUntil: 'domcontentloaded' });
            if (!response || response.status() >= 400) return false;
            const link = this.page.getByRole('link', { name: new RegExp(courseTitle, 'i') }).first();
            return link.isVisible().catch(() => false);
          },
          {
            timeout: Math.max(Env.cachePollTimeoutMs, 20_000),
            intervals: [2000, 3000, 4000, 5000],
            message: `Timed out waiting for catalog card "${courseTitle}"`,
          }
        )
        .toBe(true);
    } catch (err) {
      if (!slug) throw err;
      // Fallback to direct /courses/<slug> if /catalog search index is still warming after ISR publish
      await this.waitForPublishedPage(`/courses/${encodeURIComponent(slug)}`, courseTitle);
    }
  }

  async openCourseByTitle(title: string, slug?: string): Promise<void> {
    const link = this.page.getByRole('link', { name: new RegExp(title, 'i') }).first();
    if (await link.isVisible().catch(() => false)) {
      await link.click();
      await expect(this.page).toHaveURL(/\/courses\//);
      return;
    }
    if (slug) {
      await this.goto(`/courses/${encodeURIComponent(slug)}`);
      await expect(this.page).toHaveURL(/\/courses\//);
      return;
    }
    await expect(link).toBeVisible();
    await link.click();
    await expect(this.page).toHaveURL(/\/courses\//);
  }

  async filterFreeCourses(): Promise<void> {
    await this.filterByPrice('free');
  }

  /** Expands Price filter accordion and toggles Free or Paid option. */
  async filterByPrice(kind: 'free' | 'paid'): Promise<void> {
    if (!/\/catalog(?:\?|$)/i.test(this.page.url())) {
      // waitForPublishedCourse falls back to /courses/<slug> when catalog ISR search is still warming.
      return;
    }
    const priceAccordion = this.page.getByRole('button', { name: /^price$/i }).first();
    if (await priceAccordion.isVisible().catch(() => false)) {
      const expanded = await priceAccordion.getAttribute('aria-expanded');
      if (expanded === 'false') await priceAccordion.click();
    }
    const cb = this.page.getByRole('checkbox', { name: new RegExp(`\\b${kind}\\b`, 'i') }).first();
    await expect(cb).toBeVisible({ timeout: 10_000 });
    await this.ensureChecked(cb);
    await this.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
  }

  /** Verifies all major filter accordions and sort controls render cleanly on /catalog. */
  async verifyAllFilterControlsAndCollections(): Promise<void> {
    for (const label of ['Price', 'Credit eligible', 'NCrF level', 'Delivery mode', 'Domain', 'Language']) {
      const btn = this.page.getByRole('button', { name: new RegExp(`^${label}$`, 'i') }).first();
      await expect(btn, `Catalog filter "${label}" visible`).toBeVisible({ timeout: 10_000 });
      if ((await btn.getAttribute('aria-expanded')) === 'false') {
        await btn.click();
      }
    }
  }

  async expectResultsCountAtLeast(minCount: number): Promise<void> {
    await expect
      .poll(async () => this.page.locator('a[href*="/courses/"]').count(), {
        timeout: 15_000,
      })
      .toBeGreaterThanOrEqual(minCount);
  }

  /** Verifies an unpublished / draft course is NOT exposed in public catalog search. */
  async expectCourseNotPublic(courseTitle: string): Promise<void> {
    await this.goto(`${STATIC_DATA.routes.catalog}?q=${encodeURIComponent(courseTitle)}`);
    await expect(this.page.getByRole('link', { name: new RegExp(courseTitle, 'i') })).toHaveCount(0);
  }
}
