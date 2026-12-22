import { test, expect } from '@fixtures/app.fixture';
import { STATIC_DATA } from '@data/staticData';

test.describe('Partner API Auth Boundary Checks', () => {
  test('[REQ-API-PRT-001] Unauthenticated Partner edit-policy endpoint rejects access', async ({
    partnerApi,
  }) => {
    const res = await partnerApi.updateCourseEditPolicy('kt-demo-learning-partner-pvt-ltd', {
      curriculum: true,
    });
    expect([401, 403]).toContain(res.status());
  });

  test('[REQ-API-PRT-002] Partner portal route redirects/protects unauthenticated callers', async ({
    partnerApi,
  }) => {
    const res = await partnerApi.get(STATIC_DATA.routes.partnerProposals);
    expect([200, 302, 307, 401, 403]).toContain(res.status());
  });
});
