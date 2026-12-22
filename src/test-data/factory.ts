import { faker } from '@faker-js/faker';
import type {
  CourseProposalData,
  InternshipListingData,
  LearnerProfileData,
} from '@models/types';

export function buildRunId(prefix = 'pw'): string {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const rand = faker.string.alphanumeric({ length: 4, casing: 'lower' });
  return `${prefix}-${stamp}-${rand}`;
}

export function buildUniqueEmail(rolePrefix: string, domain = 'pwswayamkt.test'): string {
  return `${buildRunId(rolePrefix)}@${domain}`.toLowerCase();
}

export function buildLearnerProfile(): LearnerProfileData {
  return {
    firstName: faker.person.firstName().replace(/[^A-Za-z]/g, '') || 'Asha',
    lastName: faker.person.lastName().replace(/[^A-Za-z]/g, '') || 'Verma',
    mobile: `9${faker.string.numeric(9)}`,
    dob: '2001-05-14',
    gender: 'Female',
    state: 'Tamil Nadu',
    city: 'Chennai',
    pincode: '600036',
    learnerType: 'College Student',
    institutionName: 'IIT Madras Demo Institute',
    rollNumber: `PW${faker.string.numeric(6)}`,
    yearOfStudy: '3',
  };
}

export function buildCourseProposal(runId = buildRunId('crs')): CourseProposalData {
  const title = `PW Auto Foundations ${runId}`;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    title,
    slug,
    lmsCourseId: `PW-${runId.toUpperCase()}`,
    sector: 'IT & Services',
    level: 'NCrF 5.0',
    durationHours: 12,
    language: 'English',
    mode: 'Online self-paced',
    summary: `Automated Playwright verification course (${runId}) covering core workflow validation, catalog visibility, and learner enrollment readiness.`,
    instructorName: `Dr. ${faker.person.fullName()}`,
    instructorBio: 'Automation test faculty profile generated dynamically for preprod E2E validation.',
    skills: ['Python', 'SQL'],
    weeks: [
      { weekNumber: 1, title: 'Foundations & Architecture', outline: 'Core workflow overview and concepts.' },
      { weekNumber: 2, title: 'API & Integration Essentials', outline: 'Contract testing and webhooks.' },
      { weekNumber: 3, title: 'Hands-on Lab Exercise', outline: 'Practical scenario verification.' },
      { weekNumber: 4, title: 'Assessment & Wrap-Up', outline: 'Final quiz and completion criteria.' },
    ],
  };
}

export function buildInternshipListing(runId = buildRunId('int')): InternshipListingData {
  return {
    title: `PW QA Automation Intern ${runId}`,
    department: 'Quality Engineering',
    workMode: 'Remote',
    durationMonths: 3,
    stipendMonthly: 15000,
    openings: 2,
    skills: ['Python', 'SQL'],
    description: `Synthetic preprod internship listing (${runId}) created by Playwright automation to validate publishing, learner apply, PII masking, shortlist, contact reveal, and offer status updates.`,
  };
}
