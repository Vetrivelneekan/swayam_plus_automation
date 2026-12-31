export * from './course';

export type UserRole =
  | 'learner'
  | 'partner'
  | 'nodal'
  | 'pic'
  | 'employer'
  | 'admin';

export interface AccountInfo {
  role: UserRole;
  email: string;
  firstName: string;
  lastName: string;
  mobile: string;
  slug?: string;
}

export interface LearnerProfileData {
  firstName: string;
  lastName: string;
  mobile: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  state: string;
  city: string;
  pincode: string;
  learnerType: 'College Student' | 'School Student' | 'Working Professional' | 'Faculty' | 'Others';
  institutionName: string;
  rollNumber: string;
  yearOfStudy: string;
}

export interface CourseProposalData {
  title: string;
  slug: string;
  lmsCourseId: string;
  sector: string;
  level: string;
  durationHours: number;
  language: string;
  mode: string;
  summary: string;
  instructorName: string;
  instructorBio: string;
  skills: string[];
  weeks: Array<{ weekNumber: number; title: string; outline: string }>;
}

export interface InternshipListingData {
  title: string;
  department: string;
  workMode: 'Remote' | 'On-site' | 'Hybrid';
  durationMonths: number;
  stipendMonthly: number;
  openings: number;
  skills: string[];
  description: string;
}

export interface MailpitMessageSummary {
  ID: string;
  MessageID: string;
  From: { Name: string; Address: string };
  To: Array<{ Name: string; Address: string }>;
  Subject: string;
  Created: string;
  Snippet: string;
}

export interface MailpitMessageDetail {
  ID: string;
  Subject: string;
  Text: string;
  HTML: string;
  Created: string;
}

export interface StepRecord {
  title: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  error?: string;
}

export interface CustomTestRecord {
  id: string;
  title: string;
  fullTitle: string;
  project: string;
  file: string;
  status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
  durationMs: number;
  retries: number;
  error?: string;
  screenshots: string[];
  requirementIds: string[];
  steps: StepRecord[];
}

export interface RunAccountEntry {
  role: UserRole;
  email: string;
  mode: 'fresh' | 'static';
  slug?: string;
  recoveryCodes?: string[];
  createdAt: string;
  notes?: string;
}

export interface RunEntityEntry {
  kind: 'course' | 'proposal' | 'internship' | 'agency' | 'application' | 'redirect';
  title: string;
  slugOrId?: string;
  url?: string;
  status?: string;
  recordedAt: string;
}

export interface RunStateData {
  runId: string;
  startedAt: string;
  suite: string;
  accounts: RunAccountEntry[];
  entities: RunEntityEntry[];
}
