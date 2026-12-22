import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';

test.describe('API Smoke Checks @smoke', () => {
  test('[REQ-API-001] Public core routes respond HTTP 200 @smoke', async ({ domainApi }) => {
    const home = await domainApi.checkHome();
    expect(home.status(), 'GET /').toBe(200);

    const catalog = await domainApi.checkCatalog(Env.smokeSearchTerm);
    expect(catalog.status(), 'GET /catalog').toBe(200);

    const internships = await domainApi.checkInternships();
    expect(internships.status(), 'GET /internships').toBe(200);

    const login = await domainApi.checkLogin();
    expect(login.status(), 'GET /login').toBe(200);
  });

  test('[REQ-API-002] Published ICC course detail route responds HTTP 200 @smoke', async ({ courseApi }) => {
    const res = await courseApi.getPublicCoursePage(Env.liveCourseSlug);
    expect(res.status(), `GET /courses/${Env.liveCourseSlug}`).toBe(200);
    const html = await res.text();
    expect(html.toLowerCase()).toContain('action dynamics');
  });

  test('[REQ-API-003] Mailpit API is reachable when configured @smoke', async ({ mailpitApi }) => {
    test.skip(
      !Env.mailpitUser || !Env.mailpitPassword,
      'MAILPIT_USER / MAILPIT_PASSWORD not set in .env — configure to enable OTP smoke tests'
    );
    const messages = await mailpitApi.listMessages(5);
    expect(Array.isArray(messages)).toBe(true);
  });
});
