import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';
import { buildLearnerProfile, buildUniqueEmail } from '@data/factory';

/**
 * Primary Learner Smoke & Sanity suite (`npm run test:smoke`).
 * Verifies public site health, login validations, search/filters, AND
 * full fresh-account Learner signup -> Mailpit OTP -> onboarding validations ->
 * profile completion -> catalog search -> free course enrollment.
 */
test.describe('Learner Smoke & Sanity @smoke', () => {
  test('[REQ-SMK-001] Public homepage, search, and all 3 published ICC courses render @smoke', async ({
    homePage,
    catalogPage,
    courseDetailsPage,
  }) => {
    await homePage.open();
    await homePage.expectCoreElementsVisible();

    await catalogPage.searchFor(Env.smokeSearchTerm);
    await catalogPage.expectResultsCountAtLeast(1);
    await expect(catalogPage.courseCardLink('icc-action-dynamics')).toBeVisible();
    await expect(catalogPage.courseCardLink('icc-teams-achievements-and-records')).toBeVisible();
    await expect(catalogPage.courseCardLink('icc-player-performance-and-standings')).toBeVisible();

    await catalogPage.courseCardLink('icc-action-dynamics').click();
    await courseDetailsPage.expectCourseTitle(/ICC Action Dynamics/i);
    await courseDetailsPage.expectFreeBadge();
  });

  test('[REQ-SMK-002] Login form blocks invalid email input @smoke', async ({ loginPage }) => {
    await loginPage.open();
    await loginPage.submitEmail('not-a-valid-email');
    await loginPage.expectInvalidEmailValidation();
  });

  test('[REQ-SMK-003] Fresh Learner signup, onboarding validations, search, and free course enroll @smoke', async ({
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

    // 1. Auto-create fresh Learner account via passwordless Mailpit OTP
    await loginPage.completeLoginWithMailpit(freshEmail, 'learner', mailpitApi);

    // 2. Verify onboarding validations on empty submit, then fill valid profile
    if (await dashboardPage.isOnboardingScreen()) {
      await dashboardPage.expectOnboardingValidationOnEmptySubmit();
      await dashboardPage.fillLearnerOnboarding(profile);
    }

    await dashboardPage.openDashboard();

    // 3. Search catalog & enroll in a native free course
    await catalogPage.searchFor(Env.smokeFreeCourseTitle);
    await catalogPage.filterFreeCourses();
    await catalogPage.openCourseByTitle(Env.smokeFreeCourseTitle);
    await courseDetailsPage.expectFreeBadge();

    const mode = await courseDetailsPage.clickPrimaryEnrollmentCta();
    if (mode === 'native') {
      await courseDetailsPage.completeNativeFreeEnrollmentWizard();
      await dashboardPage.expectCourseInDashboard(Env.smokeFreeCourseTitle);
    }
  });
});
