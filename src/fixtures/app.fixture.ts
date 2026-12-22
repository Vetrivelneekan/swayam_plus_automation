import { test as base, expect } from '@playwright/test';
import { MailpitApi } from '@api/MailpitApi';
import { DomainApi } from '@api/DomainApi';
import { CourseApi } from '@api/CourseApi';
import { PartnerApi } from '@api/PartnerApi';
import { InternshipApi } from '@api/InternshipApi';
import { LoginPage } from '@pages/LoginPage';
import { HomePage } from '@pages/HomePage';
import { CatalogPage } from '@pages/CatalogPage';
import { CourseDetailsPage } from '@pages/CourseDetailsPage';
import { DashboardPage } from '@pages/DashboardPage';
import { PartnerPage } from '@pages/PartnerPage';
import { AdminPage } from '@pages/AdminPage';
import { NodalAgencyPage } from '@pages/NodalAgencyPage';
import { PicPage } from '@pages/PicPage';
import { EmployerPage } from '@pages/EmployerPage';

export interface AppFixtures {
  mailpitApi: MailpitApi;
  domainApi: DomainApi;
  courseApi: CourseApi;
  partnerApi: PartnerApi;
  internshipApi: InternshipApi;
  loginPage: LoginPage;
  homePage: HomePage;
  catalogPage: CatalogPage;
  courseDetailsPage: CourseDetailsPage;
  dashboardPage: DashboardPage;
  partnerPage: PartnerPage;
  adminPage: AdminPage;
  nodalAgencyPage: NodalAgencyPage;
  picPage: PicPage;
  employerPage: EmployerPage;
}

/** Centralized Dependency Injection fixture initializing Page Objects & API clients. */
export const test = base.extend<AppFixtures>({
  mailpitApi: async ({ request }, use) => { await use(new MailpitApi(request)); },
  domainApi: async ({ request }, use) => { await use(new DomainApi(request)); },
  courseApi: async ({ request }, use) => { await use(new CourseApi(request)); },
  partnerApi: async ({ request }, use) => { await use(new PartnerApi(request)); },
  internshipApi: async ({ request }, use) => { await use(new InternshipApi(request)); },
  loginPage: async ({ page }, use) => { await use(new LoginPage(page)); },
  homePage: async ({ page }, use) => { await use(new HomePage(page)); },
  catalogPage: async ({ page }, use) => { await use(new CatalogPage(page)); },
  courseDetailsPage: async ({ page }, use) => { await use(new CourseDetailsPage(page)); },
  dashboardPage: async ({ page }, use) => { await use(new DashboardPage(page)); },
  partnerPage: async ({ page }, use) => { await use(new PartnerPage(page)); },
  adminPage: async ({ page }, use) => { await use(new AdminPage(page)); },
  nodalAgencyPage: async ({ page }, use) => { await use(new NodalAgencyPage(page)); },
  picPage: async ({ page }, use) => { await use(new PicPage(page)); },
  employerPage: async ({ page }, use) => { await use(new EmployerPage(page)); },
});

export { expect };
