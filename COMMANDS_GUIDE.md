# SWAYAM Plus — Commands & Execution Behavior Guide

This repository uses a streamlined **4-Endpoint End-to-End Architecture** (`e2e`, `partner`, `employer`, `learner`) plus `auth:admin` and `typecheck`.

---

## 1. The 4 Primary Test Endpoints

| Command | Scope Covered | Account Mode |
|---|---|---|
| **`npm run e2e`** | **Overall Closed-Loop E2E:** Public/API/Guest security checks → Fresh Partner Creation → Course Proposal → PIC → Admin Publish → Fresh Employer Creation → Internship Listing → Admin Publish → Fresh Learner Signup/Onboarding → Enrolls in Created Partner Course till `Continue learning` (+ ICC LMS SSO) → Same Learner Turns on Internships & Applies to Created Employer Internship → Employer PII Mask → Shortlist → Reveal Contact → Offered → Learner Sees `Shortlisted / Offered` | Fresh Partner, Employer & Learner by default |
| **`npm run partner`** | **Exclusive Partner Journey:** Become Partner (`/eoi` → Mailpit → Admin EOI Approve → 5-step DD w/ PDFs → Admin DD Approve + Signed MOU PDF + Onboard → First-login OTP + 2FA) → Propose Free Course → Admin Send to PIC → PIC Accept → Admin Forward → Builder Details → Admin Approve, Schedule & Publish → Fresh Learner Enrolls in Created Course till **`Continue learning`** button & Partner LMS Redirect | Fresh Partner & Learner by default |
| **`npm run employer`** | **Exclusive Employer Journey:** Become Employer (`/eoi/employer` email & CIN validations + 4 statutory PDFs → Mailpit → Admin Onboard + Talent Search → 2FA) → Create 5-section Internship Listing → Admin Approve & Publish + Mailpit live email → Fresh Learner Turns on Internships (3-step wizard + Résumé PDF) & Applies → Employer PII Mask → **`Shortlist`** → `Show contact` (Email & Phone) → `Offered` → Learner Dashboard Sync | Fresh Employer & Learner by default |
| **`npm run learner`** | **Exclusive Learner Journey:** Guest Auth Guards + `/login` Invalid Email Check → Fresh Learner Mailpit OTP Signup → Onboarding Validations + DPDP Consent + Profile State Check → Search Catalog & Free Filter → Enroll in Partner Course (`AccountStore.lastCourse` or live Free fallback) till **`Continue learning`** → Switch to `My internships` → 3-step `Turn on internships` + Résumé PDF → Apply to Employer Internship (`AccountStore.lastInternship` or live fallback) & Confirm `Applied` | Fresh Learner by default |

---

## 2. Authentication & Typecheck Commands

| Command | Purpose |
|---|---|
| **`npm run auth:admin`** | Refreshes Admin session (`playwright/.auth/admin.json`). Automatically retrieves Admin's Mailpit OTP (`STATIC_ADMIN_EMAIL`) and waits for the 6-digit Authenticator 2FA code when required. |
| **`npm run typecheck`** | Runs `tsc --noEmit` across `src/`, `tests/`, and `playwright.config.ts`. |

---

## 3. Useful CLI Flags

Every endpoint runs via `scripts/run-checklist.mjs` in **1 headed Chrome window** (`--start-maximized`, dynamic `viewport: null` so content fits any window resize) and auto-opens `reports/swayam-summary-latest.html` at completion.

- Fast headless run for CI: `npm run e2e -- --headless --no-open`
- Skip auto-opening HTML report: `npm run partner -- --no-open`
- Adjust slow-motion delay (default `250ms`): `npm run employer -- --slowmo=0`
- Reuse already-created saved accounts instead of onboarding new orgs: `npm run e2e -- --reuse` (or `--reuse-partner`, `--reuse-employer`, `--reuse-learner`)

---

## 4. Generated Reports & Local State (Gitignored)

- `reports/swayam-summary-latest.html` & `.json` — Custom live checklist report with `[REQ-*]` IDs, step timings, and `RunState` entities/accounts.
- `reports/accounts-cache.json` — Non-secret ledger of the latest created Partner, Employer, PIC, Learner, Course slug/title, and Internship title.
- `playwright/.auth/<role>.json` & `totp-secrets.json` — Local saved sessions and auto-captured TOTP keys for automation-created Partner/Employer/PIC accounts.
- `playwright-report/` & `test-results/` — Standard Playwright HTML report, traces, videos, and failure screenshots.
