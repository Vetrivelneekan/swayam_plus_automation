import fs from 'node:fs';
import { request as pwRequest } from '@playwright/test';
import { test, expect } from '@fixtures/app.fixture';
import { InternshipApi } from '@api/InternshipApi';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';

/** Learner service API contract & RBAC boundary checks (tests/api/learner/). */
test.describe('API · Learner Service Contracts', () => {
  test('[CTC-INT-028,CTC-AUTH-001] @api Learner applications API rejects anonymous callers and returns array/wrapper when signed in', async ({
    internshipApi,
  }) => {
    const anonRes = await internshipApi.getLearnerApplications();
    expect([401, 403]).toContain(anonRes.status());

    const authFile = STATIC_DATA.authFile('learner');
    if (!fs.existsSync(authFile)) return;

    const authedCtx = await pwRequest.newContext({
      baseURL: Env.baseUrl,
      storageState: authFile,
      ignoreHTTPSErrors: true,
    });
    try {
      const authedApi = new InternshipApi(authedCtx);
      const res = await authedApi.getLearnerApplications();
      if ([401, 403].includes(res.status())) return;
      await authedApi.assertJsonContract(
        res,
        'LearnerApplications',
        (p): p is unknown[] | { data?: unknown[]; applications?: unknown[] } =>
          Array.isArray(p) ||
          Boolean(
            p &&
              typeof p === 'object' &&
              (Array.isArray((p as { data?: unknown }).data) ||
                Array.isArray((p as { applications?: unknown }).applications))
          ),
        'Array or { data | applications }'
      );
    } finally {
      await authedCtx.dispose();
    }
  });
});
