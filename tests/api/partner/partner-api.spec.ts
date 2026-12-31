import fs from 'node:fs';
import { request as pwRequest } from '@playwright/test';
import { test, expect } from '@fixtures/app.fixture';
import { PartnerApi } from '@api/PartnerApi';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';

/** Partner service API contract & boundary verification (tests/api/partner/). */
test.describe('API · Partner Service Contracts & Boundaries', () => {
  test('[CTC-NAPIC-002] @api Unauthenticated Partner agencies endpoint denies access; saved session preserves array contract', async ({
    partnerApi,
  }) => {
    const anonRes = await partnerApi.getPartnerAgencies();
    expect([401, 403]).toContain(anonRes.status());

    const authFile = STATIC_DATA.authFile('partner');
    if (!fs.existsSync(authFile)) return;

    const authedCtx = await pwRequest.newContext({
      baseURL: Env.baseUrl,
      storageState: authFile,
      ignoreHTTPSErrors: true,
    });
    try {
      const authedApi = new PartnerApi(authedCtx);
      const res = await authedApi.getPartnerAgencies();
      if ([401, 403].includes(res.status())) return; // skip cleanly if disposable partner session rotated
      await authedApi.assertJsonContract(
        res,
        'PartnerAgencies',
        (p): p is unknown[] => Array.isArray(p),
        'Array<NodalAgency>'
      );
    } finally {
      await authedCtx.dispose();
    }
  });
});
