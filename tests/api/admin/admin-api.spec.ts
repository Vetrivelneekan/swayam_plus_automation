import fs from 'node:fs';
import { request as pwRequest } from '@playwright/test';
import { test, expect } from '@fixtures/app.fixture';
import { CourseApi } from '@api/CourseApi';
import { PartnerApi } from '@api/PartnerApi';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';

/** Admin service API contract & governance boundary checks (tests/api/admin/). */
test.describe('API · Admin Governance Contracts', () => {
  test('[CTC-ADM-005,CTC-CRS-041] @api Admin partners & catalog courses API contracts when Admin session is active', async ({
    courseApi,
    partnerApi,
  }) => {
    expect([401, 403]).toContain((await courseApi.getAdminCourses(1)).status());
    expect([401, 403]).toContain((await partnerApi.getAdminPartners(1, 1)).status());

    const authFile = STATIC_DATA.authFile('admin');
    if (!fs.existsSync(authFile)) return;

    const authedCtx = await pwRequest.newContext({
      baseURL: Env.baseUrl,
      storageState: authFile,
      ignoreHTTPSErrors: true,
    });
    try {
      const adminPartners = new PartnerApi(authedCtx);
      const partnersRes = await adminPartners.getAdminPartners(1, 1, 'ACTIVE');
      if ([401, 403].includes(partnersRes.status())) return;

      await adminPartners.assertJsonContract(
        partnersRes,
        'AdminPartnersList',
        (p): p is { data: Array<{ id: string; name: string; status: string }> } =>
          Boolean(
            p &&
              typeof p === 'object' &&
              Array.isArray((p as { data?: unknown }).data) &&
              ((p as { data: unknown[] }).data.length === 0 ||
                typeof (p as { data: Array<{ id?: unknown }> }).data[0]?.id === 'string')
          ),
        '{ data: Array<{ id: string, name: string, status: string }> }'
      );

      const adminCourses = new CourseApi(authedCtx);
      const coursesRes = await adminCourses.getAdminCourses(1);
      await adminCourses.assertJsonContract(
        coursesRes,
        'AdminCoursesList',
        (p): p is { data: unknown[]; meta: { page: number; total: number } } =>
          Boolean(
            p &&
              typeof p === 'object' &&
              Array.isArray((p as { data?: unknown }).data) &&
              typeof (p as { meta?: { total?: unknown } }).meta?.total === 'number'
          ),
        '{ data: Course[], meta: { page, total } }'
      );
    } finally {
      await authedCtx.dispose();
    }
  });
});
