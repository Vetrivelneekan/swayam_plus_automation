import { test, expect } from '@fixtures/app.fixture';

test.describe('Learner Public Catalog & Course API Checks', () => {
  test('[REQ-API-LRN-001] All 3 ICC courses serve HTTP 200 publicly', async ({ courseApi }) => {
    for (const slug of [
      'icc-action-dynamics',
      'icc-teams-achievements-and-records',
      'icc-player-performance-and-standings',
    ]) {
      const res = await courseApi.getPublicCoursePage(slug);
      expect(res.status(), slug).toBe(200);
    }
  });

  test('[REQ-API-LRN-002] Unauthenticated internship application endpoint rejects access', async ({
    internshipApi,
  }) => {
    const res = await internshipApi.applyAsLearner({ listingId: 'test' });
    expect([401, 403]).toContain(res.status());
  });
});
