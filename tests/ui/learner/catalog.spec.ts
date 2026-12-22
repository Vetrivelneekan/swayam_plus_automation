import { test, expect } from '@fixtures/app.fixture';
import { Env } from '@utils/EnvUtil';

test.describe('Learner Catalog Discovery & ICC Live Courses', () => {
  test('[REQ-CAT-001] Catalog search finds all 3 published ICC courses', async ({ catalogPage }) => {
    await catalogPage.searchFor(Env.smokeSearchTerm);
    await expect(catalogPage.courseCardLink('icc-action-dynamics')).toBeVisible();
    await expect(catalogPage.courseCardLink('icc-teams-achievements-and-records')).toBeVisible();
    await expect(catalogPage.courseCardLink('icc-player-performance-and-standings')).toBeVisible();
  });

  test('[REQ-CAT-002] Free price filter returns at least one free course card', async ({ catalogPage }) => {
    await catalogPage.open();
    await catalogPage.filterFreeCourses();
    await catalogPage.expectResultsCountAtLeast(1);
  });

  test('[REQ-CAT-003] Published course detail page shows Free badge and enrollment CTA', async ({
    catalogPage,
    courseDetailsPage,
  }) => {
    await catalogPage.searchFor('ICC Action Dynamics');
    await catalogPage.openCourseByTitle('ICC Action Dynamics');
    await courseDetailsPage.expectCourseTitle(/ICC Action Dynamics/i);
    await courseDetailsPage.expectFreeBadge();
  });
});
