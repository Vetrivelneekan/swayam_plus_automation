import { test as base, expect, type Page } from '@playwright/test';
import { Env } from '@utils/EnvUtil';

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Production Read-Only Verification Fixture (Balaji Comment #9):
 * Hard-blocks any HTTP write (POST, PUT, PATCH, DELETE) targeting BASE_URL so
 * post-deployment verification can NEVER create, mutate, or delete live production data.
 */
export const test = base.extend<{ readOnlyPage: Page }>({
  readOnlyPage: async ({ browser }, use) => {
    const baseHost = new URL(Env.baseUrl).host;
    const context = await browser.newContext({
      viewport: Env.headless ? { width: 1920, height: 1080 } : null,
      locale: 'en-IN',
      timezoneId: 'Asia/Kolkata',
      ignoreHTTPSErrors: true,
    });
    const blockedMutations: string[] = [];

    await context.route('**/*', async (route) => {
      const req = route.request();
      const method = req.method().toUpperCase();
      let reqHost = '';
      try {
        reqHost = new URL(req.url()).host;
      } catch {
        reqHost = '';
      }

      if (reqHost === baseHost && !READ_ONLY_METHODS.has(method)) {
        const msg = `Blocked non-read-only ${method} request on read-only verification profile: ${req.url()}`;
        blockedMutations.push(msg);
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });

    const page = await context.newPage();
    try {
      await use(page);
    } finally {
      await context.close();
    }
    expect(
      blockedMutations,
      'Read-only production profile must never trigger write requests'
    ).toEqual([]);
  },
});

export { expect };
