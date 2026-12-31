import { AccountStore } from '@utils/AccountStore';
import type {
  CourseProposalData,
  InternshipListingData,
  LearnerProfileData,
} from '@models/types';

const PARTNER_INSTITUTES = [
  'Apex Academy',
  'Nalanda Institute',
  'Takshashila Learning',
  'Horizon EduTech',
  'Vidyapeeth Center',
  'Pragati Skills',
  'Sankalp Academy',
  'Navodaya Institute',
  'Uday Learning Hub',
  'Gurukul Digital',
  'Saraswati Academy',
  'Kautilya School',
  'Bodhi EdTech',
  'Lakshya Institute',
  'Vikramshila Center',
  'Shiksha Kendra',
] as const;

const COURSE_TOPICS = [
  'Cloud Computing Foundations',
  'Data Analytics Essentials',
  'Full Stack Web Engineering',
  'Python for Data Science',
  'DevOps and CI Practice',
  'Applied Machine Learning',
  'Database Design with SQL',
  'Cybersecurity Fundamentals',
  'Enterprise Java Systems',
  'Modern React Architecture',
  'Software Testing and QA',
  'AI Prompt Engineering',
  'Microservices Architecture',
  'Linux System Administration',
  'Financial Data Modelling',
  'Digital Supply Chain Ops',
] as const;

const EMPLOYER_COMPANIES = [
  'Meridian Tech',
  'Verve Systems',
  'Crestwave Labs',
  'Quantum Edge',
  'Nakshatra Software',
  'Aether Solutions',
  'Polaris Digital',
  'BluePeak Info',
  'Vanguard Cloud',
  'Stratos Works',
  'Zenith Robotics',
  'Vertex Data',
  'Helios Silicon',
  'Indus Logic',
  'Kinetix Systems',
  'Summit AI',
] as const;

const INTERNSHIP_ROLES = [
  'Software QA Intern',
  'Cloud Engineering Intern',
  'Backend Developer Intern',
  'Data Analyst Intern',
  'Frontend React Intern',
  'DevOps Automation Intern',
  'Security Analyst Intern',
  'Product Testing Intern',
  'ML Research Intern',
  'Full Stack Intern',
  'Database Ops Intern',
  'API Integration Intern',
  'UI Systems Intern',
  'Platform Reliability Intern',
  'Automation Engineer Intern',
  'Technical Analyst Intern',
] as const;

const LEARNER_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Priya', 'Vikram', 'Meera', 'Karthik', 'Divya',
  'Siddharth', 'Neha', 'Arjun', 'Kavya', 'Nikhil', 'Pooja', 'Rahul', 'Sneha',
  'Aditya', 'Bhavna', 'Chetan', 'Deepika', 'Esha', 'Gaurav', 'Harsha', 'Ishaan',
  'Jaya', 'Kiran', 'Lakshmi', 'Manish', 'Nandini', 'Omkar', 'Pranav', 'Ritu',
] as const;

const FACULTY_SURNAMES = [
  'Sharma', 'Nair', 'Iyer', 'Verma', 'Reddy', 'Patel', 'Mehta', 'Kulkarni',
  'Rao', 'Menon', 'Gupta', 'Joshi', 'Pillai', 'Bansal', 'Das', 'Subramanian',
] as const;

export interface PartnerIdentity {
  runCode: string;
  orgName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  year: string;
  contactName: string;
  designation: string;
}

export interface EmployerIdentity {
  runCode: string;
  orgName: string;
  corporateEmail: string;
  phone: string;
  website: string;
  description: string;
  cin: string;
  pan: string;
  tan: string;
  contactName: string;
  designation: string;
}

export interface PicIdentity {
  name: string;
  email: string;
}

export interface LearnerIdentity {
  runCode: string;
  email: string;
  fullName: string;
  profile: LearnerProfileData;
}

function toSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildIndianMobile(seed: number, salt: number): string {
  const tail = String((seed * 73 + salt * 97) % 1_000_000_000).padStart(9, '0');
  return `9${tail}`;
}

/**
 * Allocates a numeric run code guaranteed not to repeat across sequential or parallel workers.
 * Pass `testInfo.parallelIndex` when running stateless workers concurrently.
 */
export function buildRunCode(workerIndex?: number): string {
  const base = String(AccountStore.nextSequenceCode());
  return typeof workerIndex === 'number' ? `${workerIndex}${base}` : base;
}

/** Builds a clean `Test Partner <Institute> <code>` identity with deduplicated name & email. */
export function buildPartnerIdentity(): PartnerIdentity {
  const { name: orgName, code } = AccountStore.reserveUniqueName(
    PARTNER_INSTITUTES,
    (inst, seq) => `Test Partner ${inst} ${seq}`
  );
  const email = AccountStore.reserveUniqueEmail('test.partner', 'testswayam.edu.in', code);
  return {
    runCode: String(code),
    orgName,
    email,
    phone: '9876543210',
    website: 'https://testswayam.edu.in',
    address: '100 Preprod Verification Lane, Chennai',
    year: '2020',
    contactName: 'Test Partner Coordinator',
    designation: 'Director',
  };
}

/** Builds a clean `Test PIC Reviewer <code>` account identity. */
export function buildPicIdentity(preferredCode?: number): PicIdentity {
  const code = preferredCode ?? AccountStore.nextSequenceCode();
  const email = AccountStore.reserveUniqueEmail('test.pic', 'testpic.edu.in', code);
  return {
    name: `Test PIC Reviewer ${code}`,
    email,
  };
}

/** Builds a clean `Test <Course Topic> <code>` course proposal never duplicating prior runs. */
export function buildCourseProposal(): CourseProposalData {
  const { name: title, code } = AccountStore.reserveUniqueName(
    COURSE_TOPICS,
    (topic, seq) => `Test ${topic} ${seq}`
  );
  const given = LEARNER_NAMES[(code - 1) % LEARNER_NAMES.length];
  const surname = FACULTY_SURNAMES[Math.floor((code - 1) / LEARNER_NAMES.length) % FACULTY_SURNAMES.length];

  return {
    title,
    slug: toSlug(title),
    lmsCourseId: `TEST-CRS-${code}`,
    sector: 'IT & Services',
    level: 'NCrF 5.0',
    durationHours: 12,
    language: 'English',
    mode: 'Online self-paced',
    summary: `Verification course ${title} covering core workflow validation, catalog visibility, and learner enrollment readiness.`,
    instructorName: `Dr. ${given} ${surname}`,
    instructorBio: 'Academic faculty profile configured for preprod course verification.',
    skills: ['Python', 'SQL'],
    weeks: [
      { weekNumber: 1, title: 'Foundations and Architecture', outline: 'Core workflow overview and concepts.' },
      { weekNumber: 2, title: 'API and Integration Essentials', outline: 'Contract testing and webhooks.' },
      { weekNumber: 3, title: 'Hands-on Lab Exercise', outline: 'Practical scenario verification.' },
      { weekNumber: 4, title: 'Assessment and Wrap-Up', outline: 'Final quiz and completion criteria.' },
    ],
  };
}

/** Builds a clean `Test Employer <Company> <code> Pvt Ltd` identity with corporate domain & deduplicated email. */
export function buildEmployerIdentity(): EmployerIdentity {
  const { name: orgName, code } = AccountStore.reserveUniqueName(
    EMPLOYER_COMPANIES,
    (company, seq) => `Test Employer ${company} ${seq} Pvt Ltd`
  );
  const corporateEmail = AccountStore.reserveUniqueEmail('test.employer', 'testemployers.com', code);
  const baseDesc =
    'Registered technology employer delivering cloud software engineering internships and mentorship programs across India for SWAYAM Plus learners.';
  const extendedDesc = Array.from(
    { length: 7 },
    () => `${baseDesc} Structured industry training builds practical engineering skills.`
  ).join(' ');

  return {
    runCode: String(code),
    orgName,
    corporateEmail,
    phone: '9876543211',
    website: 'https://testemployers.com',
    description: extendedDesc,
    cin: 'U72900TN2020PTC123456',
    pan: 'AAACP1234A',
    tan: 'CHEP12345A',
    contactName: 'Test Employer HR Lead',
    designation: 'HR Director',
  };
}

/** Builds a clean `Test <Role> <code>` internship listing never duplicating prior runs. */
export function buildInternshipListing(): InternshipListingData {
  const { name: title } = AccountStore.reserveUniqueName(
    INTERNSHIP_ROLES,
    (role, seq) => `Test ${role} ${seq}`
  );
  return {
    title,
    department: 'Quality Engineering',
    workMode: 'Remote',
    durationMonths: 3,
    stipendMonthly: 15000,
    openings: 2,
    skills: ['Python', 'SQL'],
    description: `${title} opportunity configured to validate publishing, learner applications, PII masking, shortlist selection, contact reveal, and offer workflows.`,
  };
}

/** Builds a fresh alphabetic `Test <Name>` Learner profile paired with a strictly unused email. */
export function buildLearnerIdentity(emailRolePrefix = 'test.learner'): LearnerIdentity {
  const code = AccountStore.nextSequenceCode();
  const email = AccountStore.reserveUniqueEmail(emailRolePrefix, 'testswayam.in', code);
  const given = LEARNER_NAMES[(code - 1) % LEARNER_NAMES.length];
  const lastName = given;
  const rollDigits = String(code).slice(-6).padStart(6, '0');

  const profile: LearnerProfileData = {
    firstName: 'Test',
    lastName,
    mobile: buildIndianMobile(code, given.length),
    dob: '2001-05-14',
    gender: 'Female',
    state: 'Tamil Nadu',
    city: 'Chennai',
    pincode: '600036',
    learnerType: 'College Student',
    institutionName: 'Test Demo Institute',
    rollNumber: `TEST${rollDigits}`,
    yearOfStudy: '3',
  };

  return {
    runCode: String(code),
    email,
    fullName: `${profile.firstName} ${profile.lastName}`,
    profile,
  };
}
