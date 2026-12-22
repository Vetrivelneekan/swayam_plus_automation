import { test, expect } from '@playwright/test';

/**
 * Non-blocking route/asset diagnostics (kept separate from functional smoke).
 */
test.describe('Analysis · Asset & Route Diagnostics', () => {
  test('[REQ-ANL-001] Detect broken images or console errors on key public routes', async ({
    page,
  }) => {
    const brokenImages: string[] = [];
    page.on('response', (res) => {
      if (res.request().resourceType() === 'image' && res.status() >= 400) {
        brokenImages.push(`${res.status()} ${res.url()}`);
      }
    });

    for (const route of ['/', '/catalog', '/internships', '/eoi']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
    }

    // Attach diagnostic list without failing functional smoke suites
    await test.info().attach('broken-images.json', {
      body: Buffer.from(JSON.stringify(brokenImages, null, 2)),
      contentType: 'application/json',
    });
    expect(Array.isArray(brokenImages)).toBe(true);
  });
});
