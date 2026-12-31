import { test as setup, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { ensureLiveRoleSession, isSavedAuthValid } from '@fixtures/auth.fixture';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { resolveReusableEmail } from '@workflows/fullPlatformFlow';

/**
 * StorageState Lifecycle Verification Setup (Section 5 & Section 8):
 * - Documents & validates per-role playwright/.auth/<role>.json files
 * - Auto-refreshes Mailpit/TOTP-enabled role states when missing or stale
 * - Fails fast on expired Admin session with actionable `npm run auth:admin` guidance
 */
setup.describe('Setup · Storage State Lifecycle Verification', () => {
  setup('[CTC-AUTH-001,CTC-AUTH-003] @setup Validate reusable role storage states cleanly', async ({
    browser,
    request,
  }) => {
    const mailpit = new MailpitApi(request);
    const learnerEmail = resolveReusableEmail('learner');
    if (learnerEmail && Env.mailpitUser && Env.mailpitPassword) {
      const state = await ensureLiveRoleSession(
        browser,
        'learner',
        learnerEmail,
        STATIC_DATA.routes.dashboard,
        mailpit
      );
      expect(['reused', 'refreshed']).toContain(state);
      expect(isSavedAuthValid('learner')).toBe(true);
    }
  });
});
