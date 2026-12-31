import { expect } from '@playwright/test';
import type {
  CourseCardMetadata,
  CourseDetailMetadata,
  EnrollmentWindowInfo,
  GstCalculationMode,
  PricingGstBreakdown,
} from '@models/types';

/**
 * Reusable Swayam Plus domain invariants:
 * - Card-vs-detail metadata parity (title, base price, credit eligibility badge)
 * - 18% GST arithmetic (inclusive vs exclusive)
 * - Enrollment window format & chronological order assertions (never brittle absolute dates)
 */
export const DomainAssertions = {
  /** Computes expected 18% GST figures for Free, Inclusive-GST, or Exclusive-GST fees. */
  compute18PercentGst(baseAmountInr: number, gstMode: GstCalculationMode): PricingGstBreakdown {
    if (baseAmountInr <= 0 || gstMode === 'none') {
      return {
        baseAmountInr: 0,
        discountPercent: 0,
        effectiveAmountInr: 0,
        gstRatePercent: 0,
        gstAmountInr: 0,
        totalPayableInr: 0,
        gstMode: 'none',
      };
    }

    if (gstMode === 'inclusive') {
      const gstAmountInr = Math.round((baseAmountInr * 18) / 118);
      return {
        baseAmountInr,
        discountPercent: 0,
        effectiveAmountInr: baseAmountInr,
        gstRatePercent: 18,
        gstAmountInr,
        totalPayableInr: baseAmountInr,
        gstMode,
      };
    }

    const gstAmountInr = Math.round(baseAmountInr * 0.18);
    return {
      baseAmountInr,
      discountPercent: 0,
      effectiveAmountInr: baseAmountInr,
      gstRatePercent: 18,
      gstAmountInr,
      totalPayableInr: baseAmountInr + gstAmountInr,
      gstMode,
    };
  },

  /** Extracts all INR amounts (e.g. "₹2,000") from rendered card/detail text. */
  parseInrAmounts(text: string): number[] {
    const out: number[] = [];
    for (const match of text.matchAll(/₹\s*([\d,]+)/g)) {
      const num = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(num)) out.push(num);
    }
    return out;
  },

  /** Parses an enrollment window range string such as "Enrollment 30 December 2026 – 30 June 2027". */
  parseEnrollmentWindow(text: string): EnrollmentWindowInfo {
    const rangeMatch = text.match(
      /enrol?ment(?:\s+window)?[:\s]+(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2})\s*[–—-]\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2})/i
    );
    const opensLabel = rangeMatch?.[1]?.trim();
    const closesLabel = rangeMatch?.[2]?.trim();
    const opensDate = opensLabel ? new Date(opensLabel) : undefined;
    const closesDate = closesLabel ? new Date(closesLabel) : undefined;
    const state = /enrollment closed|closed/i.test(text)
      ? 'closed'
      : /enrollment opens/i.test(text)
        ? 'upcoming'
        : /register|go to course|continue learning/i.test(text)
          ? 'open'
          : 'unknown';

    return {
      rawText: rangeMatch?.[0] ?? '',
      opensLabel,
      closesLabel,
      opensDate: opensDate && !Number.isNaN(opensDate.valueOf()) ? opensDate : undefined,
      closesDate: closesDate && !Number.isNaN(closesDate.valueOf()) ? closesDate : undefined,
      state,
    };
  },

  /** Enforces relationship & format assertions on date-dependent enrollment windows. */
  assertEnrollmentWindowOrder(windowInfo: EnrollmentWindowInfo, contextLabel = 'Enrollment window'): void {
    if (!windowInfo.opensDate || !windowInfo.closesDate) return;
    expect(
      windowInfo.opensDate.valueOf() <= windowInfo.closesDate.valueOf(),
      `${contextLabel}: start (${windowInfo.opensLabel}) must be on or before end (${windowInfo.closesLabel})`
    ).toBe(true);
  },

  /** Verifies catalog card metadata stays consistent with its course detail view. */
  assertCourseCardMatchesDetail(card: CourseCardMetadata, detail: CourseDetailMetadata): void {
    expect(detail.title.toLowerCase(), 'Course detail title must include catalog card title').toContain(
      card.title.toLowerCase().slice(0, Math.min(24, card.title.length))
    );

    if (card.creditEligible) {
      expect(detail.creditEligible, `Credit-eligible badge missing on detail page for ${card.slug}`).toBe(true);
    }

    if (card.priceKind === 'FREE') {
      expect(detail.priceKind, `Free catalog card "${card.slug}" should remain Free on detail view`).toBe('FREE');
      expect(detail.rawText).not.toMatch(/\+\s*18%\s*gst/i);
    } else if (card.displayPriceInr !== null && card.displayPriceInr > 0) {
      const formatted = card.displayPriceInr.toLocaleString('en-IN');
      expect(
        detail.rawText,
        `Paid card price ₹${formatted} should appear on detail page for ${card.slug}`
      ).toContain(formatted);
    }

    if (detail.enrollmentWindow) {
      DomainAssertions.assertEnrollmentWindowOrder(detail.enrollmentWindow, card.slug);
    }
  },
};
