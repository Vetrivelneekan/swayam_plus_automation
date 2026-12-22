import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';
import { RunState } from '@utils/RunState';
import { buildLearnerProfile, buildUniqueEmail } from '@data/factory';

/**
 * Primary Learner Smoke & Sanity suite (`npm run test:smoke` or `npm run run:smoke:watch`).
 * Uses explicit `test.step(...)` checkpoints so the terminal displays live radio checkmarks:
 *   (◎) running   (●) DONE   (✖) FAIL
 */
test.describe('Learner Smoke & Sanity @smoke', () => {
  test('[REQ-SMK-001] Public homepage, search, and all 3 published ICC courses render @smoke', async ({
    homePage,
    catalogPage,
    courseDetailsPage,
  }) => {
    await test.step('1. Open homepage and verify header/footer navigation', async () => {
      await homePage.open();
      await homePage.expectCoreElementsVisible();
    });

    await test.step('2. Search catalog for "ICC" and verify all 3 published courses appear', async () => {
      await catalogPage.searchFor(Env.smokeSearchTerm);
      await catalogPage.expectResultsCountAtLeast(3);
      await expect(catalogPage.courseCardLink('icc-action-dynamics')).toBeVisible();
      await expect(catalogPage.courseCardLink('icc-teams-achievements-and-records')).toBeVisible();
      await expect(catalogPage.courseCardLink('icc-player-performance-and-standings')).toBeVisible();
      RunState.recordEntity({
        kind: 'course',
        title: 'ICC Action Dynamics',
        slugOrId: 'icc-action-dynamics',
        url: `${Env.baseUrl}/courses/icc-action-dynamics`,
        status: 'LIVE IN CATALOG',
      });
    });

    await test.step('3. Open ICC Action Dynamics detail page and verify Free badge', async () => {
      await catalogPage.courseCardLink('icc-action-dynamics').click();
      await courseDetailsPage.expectCourseTitle(/ICC Action Dynamics/i);
      await courseDetailsPage.expectFreeBadge();
    });
  });

  test('[REQ-SMK-002] Login form blocks invalid email input @smoke', async ({ loginPage }) => {
    await test.step('1. Open /login and submit malformed email address', async () => {
      await loginPage.open();
      await loginPage.submitEmail('not-a-valid-email');
    });

    await test.step('2. Verify invalid email validation error blocks OTP request', async () => {
      await loginPage.expectInvalidEmailValidation();
    });
  });

  test('[REQ-SMK-003] Fresh Learner signup, onboarding validations, search, and free course enroll @smoke', async ({
    page,
    loginPage,
    mailpitApi,
    dashboardPage,
    catalogPage,
    courseDetailsPage,
  }) => {
    test.skip(
      !Env.mailpitUser || !Env.mailpitPassword,
      'Set MAILPIT_USER and MAILPIT_PASSWORD in .env to run fresh Learner OTP smoke test'
    );

    const freshEmail = buildUniqueEmail('pw-smoke-learner');
    const profile = buildLearnerProfile();

    await test.step(`1. Create brand-new Learner account via Mailpit OTP (${freshEmail})`, async () => {
      await loginPage.completeLoginWithMailpit(freshEmail, 'learner', mailpitApi);
      RunState.recordAccount({
        role: 'learner',
        email: freshEmail,
        mode: 'fresh',
        notes: 'Created via /login OTP & reused throughout smoke checklist',
      });
    });

    await test.step('2. Submit empty onboarding form and verify required-field validations', async () => {
      if (await dashboardPage.isOnboardingScreen()) {
        await dashboardPage.expectOnboardingValidationOnEmptySubmit();
      }
    });

    await test.step('3. Fill full Learner onboarding profile + DPDP consent and save', async () => {
      if (await dashboardPage.isOnboardingScreen()) {
        await dashboardPage.fillLearnerOnboarding(profile);
      }
      await dashboardPage.openDashboard();
    });

    await test.step(`4. Search catalog for free course "${Env.smokeFreeCourseTitle}" & apply Free filter`, async () => {
      await catalogPage.searchFor(Env.smokeFreeCourseTitle);
      await catalogPage.filterFreeCourses();
      await catalogPage.openCourseByTitle(Env.smokeFreeCourseTitle);
      await courseDetailsPage.expectFreeBadge();
    });

    await test.step('5. Enroll in free course and confirm it appears in Learner /dashboard', async () => {
      const mode = await courseDetailsPage.clickPrimaryEnrollmentCta();
      if (mode === 'native') {
        await courseDetailsPage.completeNativeFreeEnrollmentWizard();
        await dashboardPage.expectCourseInDashboard(Env.smokeFreeCourseTitle);
      }
      RunState.recordEntity({
        kind: 'course',
        title: Env.smokeFreeCourseTitle,
        status: mode === 'native' ? 'ENROLLED (FREE)' : 'REDIRECT CTA VISIBLE',
      });
    });

    await test.step('6. Verify Partner-hosted ICC course exposes enrollment/redirect CTA for Learner', async () => {
      await catalogPage.searchFor('ICC Action Dynamics');
      await catalogPage.openCourseByTitle('ICC Action Dynamics');
      await courseDetailsPage.expectCourseTitle(/ICC Action Dynamics/i);
      const ctaMode = await courseDetailsPage.clickPrimaryEnrollmentCta();
      RunState.recordEntity({
        kind: 'redirect',
        title: 'ICC Action Dynamics CTA',
        url: `${Env.baseUrl}/courses/icc-action-dynamics`,
        status: ctaMode === 'native' ? 'IN-PORTAL REGISTER OPEN' : 'GO TO COURSE REDIRECT',
      });
    });

    await test.step(`7. Verify published internship "${Env.liveInternshipTitle}" is listed live on /internships`, async () => {
      await dashboardPage.goto('/internships');
      await expect(page.getByText(new RegExp(Env.liveInternshipTitle, 'i')).first()).toBeVisible();
      RunState.recordEntity({
        kind: 'internship',
        title: Env.liveInternshipTitle,
        url: `${Env.baseUrl}/internships`,
        status: 'LIVE ON FRONTEND',
      });
    });
  });
});
