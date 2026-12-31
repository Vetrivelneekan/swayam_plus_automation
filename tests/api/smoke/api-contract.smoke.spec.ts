import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';

/**
 * Fast, read-only API Contract Smoke Suite (Balaji Comment #3 & Section 5 tests/api/smoke/).
 * Safe for parallel execution; asserts explicit response shapes and fails with actionable messages
 * naming endpoint, changed fields, and UI-only fallback guidance when an internal SPA API shifts.
 */
test.describe('API Smoke · Public Discovery Contracts & Auth Boundaries', () => {
  test('[CTC-CAT-001,CTC-NFR-012] @smoke @api /api/v1/domains contract shape matches Domain array schema', async ({
    domainApi,
  }) => {
    const res = await domainApi.getDomains();
    const domains = await domainApi.assertJsonContract(
      res,
      'PublicDomains',
      (p): p is Array<{ id: string; name: string; hue?: number }> =>
        Array.isArray(p) &&
        p.length > 0 &&
        typeof p[0]?.id === 'string' &&
        typeof p[0]?.name === 'string',
      'non-empty Array<{ id: string, name: string }>'
    );
    expect(domains.length).toBeGreaterThanOrEqual(5);
  });

  test('[CTC-CAT-002] @smoke @api /api/v1/catalog/ncrf-levels & /api/v1/features contracts', async ({
    domainApi,
  }) => {
    const ncrfRes = await domainApi.getNcrfLevels();
    const ncrf = await domainApi.assertJsonContract(
      ncrfRes,
      'CatalogNcrfLevels',
      (p): p is { levels: number[] } =>
        Boolean(p && typeof p === 'object' && Array.isArray((p as { levels?: unknown }).levels) && (p as { levels: unknown[] }).levels.every((x) => typeof x === 'number')),
      '{ levels: number[] }'
    );
    expect(ncrf.levels.length).toBeGreaterThanOrEqual(3);

    const featRes = await domainApi.getFeatureFlags();
    await domainApi.assertJsonContract(
      featRes,
      'PlatformFeatures',
      (p): p is Record<string, boolean> =>
        Boolean(p && typeof p === 'object' && !Array.isArray(p) && 'ojt' in p),
      'FeatureFlags object containing boolean flags (e.g. ojt)'
    );
  });

  test('[CTC-INT-028] @smoke @api /api/v1/refdata/picklists/skills/options contract', async ({
    domainApi,
  }) => {
    const res = await domainApi.getSkillOptions();
    const skills = await domainApi.assertJsonContract(
      res,
      'SkillsPicklistOptions',
      (p): p is Array<{ value: string; label: string }> =>
        Array.isArray(p) &&
        p.length > 0 &&
        typeof p[0]?.value === 'string' &&
        typeof p[0]?.label === 'string',
      'non-empty Array<{ value: string, label: string }>'
    );
    expect(skills.some((s) => /python/i.test(s.label))).toBe(true);
  });

  test('[CTC-AUTH-001,CTC-ADM-011] @smoke @api Unauthenticated protected APIs enforce 401/403', async ({
    courseApi,
    partnerApi,
    internshipApi,
    mailpitApi,
  }) => {
    Env.assertMailpitConfigured();
    const messages = await mailpitApi.listMessages(5);
    expect(Array.isArray(messages)).toBe(true);

    expect([401, 403]).toContain((await courseApi.getAdminCourses(1)).status());
    expect([401, 403]).toContain((await partnerApi.getAdminPartners(1, 1)).status());
    expect([401, 403]).toContain((await partnerApi.getPartnerAgencies()).status());
    expect([401, 403]).toContain((await internshipApi.getLearnerApplications()).status());
  });
});
