/**
 * Swayam Plus Domain Models — Course Catalog, Pricing/18% GST, Enrollment Windows & API Contracts.
 * Addresses architecture design for card-vs-detail parity, credit badges, GST math, and date relationships.
 */

export type CoursePriceKind = 'FREE' | 'PAID' | 'OFFER_FREE';

export type GstCalculationMode = 'inclusive' | 'exclusive' | 'none';

export interface PricingGstBreakdown {
  baseAmountInr: number;
  discountPercent: number;
  effectiveAmountInr: number;
  gstRatePercent: number;
  gstAmountInr: number;
  totalPayableInr: number;
  gstMode: GstCalculationMode;
}

export type EnrollmentWindowState = 'upcoming' | 'open' | 'closed' | 'unknown';

export interface EnrollmentWindowInfo {
  rawText: string;
  opensLabel?: string;
  closesLabel?: string;
  opensDate?: Date;
  closesDate?: Date;
  state: EnrollmentWindowState;
}

export interface CourseCardMetadata {
  title: string;
  slug: string;
  partnerName?: string;
  priceKind: CoursePriceKind;
  displayPriceInr: number | null;
  creditEligible: boolean;
  ncrfLevel?: string;
  language?: string;
  rawText: string;
}

export interface CourseDetailMetadata {
  title: string;
  slug: string;
  partnerName?: string;
  priceKind: CoursePriceKind;
  pricing?: PricingGstBreakdown;
  creditEligible: boolean;
  ncrfLevel?: string;
  enrollmentWindow?: EnrollmentWindowInfo;
  primaryCtaLabel: string;
  rawText: string;
}

export interface SeededCourseRef {
  key: 'freeCourse' | 'paidCourse' | 'paidStandardCourse' | 'creditEligibleCourse' | 'partnerHostedCourse' | 'closedEnrollmentCourse';
  title?: string;
  slug?: string;
  priceKind: CoursePriceKind;
  creditEligible: boolean;
}

export interface ApiContractMismatch {
  contractName: string;
  endpoint: string;
  status: number;
  reason: string;
  fallbackHint: string;
}
