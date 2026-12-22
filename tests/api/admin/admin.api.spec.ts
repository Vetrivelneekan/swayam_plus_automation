import { test, expect } from '@fixtures/app.fixture';

test.describe('Admin API Auth Boundary Checks', () => {
  test('[REQ-API-ADM-001] Unauthenticated Admin course publish endpoint rejects access', async ({
    courseApi,
  }) => {
    const res = await courseApi.setCourseStatus('icc-action-dynamics', 'PUBLISHED');
    expect([401, 403]).toContain(res.status());
  });

  test('[REQ-API-ADM-002] Unauthenticated Admin internship approve endpoint rejects access', async ({
    internshipApi,
  }) => {
    const res = await internshipApi.approveListing('non-existent-id');
    expect([401, 403]).toContain(res.status());
  });
});
