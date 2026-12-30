# SWAYAM Plus — 3-Pillar Automation Strategy & Positive/Negative Test Case Mapping

**Branch:** `feat/three-pillar-tc-mapping` (branched from `feat/streamlined-e2e-flows`)
**Baseline Specs:** [`01-partner-journey.spec.ts`](../tests/e2e/01-partner-journey.spec.ts), [`02-employer-journey.spec.ts`](../tests/e2e/02-employer-journey.spec.ts), [`03-learner-journey.spec.ts`](../tests/e2e/03-learner-journey.spec.ts), [`04-overall-e2e.spec.ts`](../tests/e2e/04-overall-e2e.spec.ts)
**Source Workbooks Analyzed:**
- `SWAYAM_Plus_Automation_Eligible_Test_Cases (1).xlsx` (`1,699` SIT TCs -> `1,585` eligible / `114` excluded manual-only)
- `SWAYAM_Plus_Automated_Mapped_Test_Cases.xlsx` (`137` already mapped across existing 4 Playwright E2E flows)
- `SWAYAM_Plus_Common_Module_Mapping.xlsx` (`198` AI-generated raw modules -> `26` Common Modules across `8` Domains + `13` Open Fails / `6` Blocked)

---

## 1. Executive Case for the Manager: Why We Must Consolidate Instead of Blindly Mapping 1,585 TCs

Manual SIT cases were authored page-by-page using AI (`198` raw modules / `1,699` cases). Attempting a **1:1 UI automation script per test case (`1,585` tests, estimated `4,209.5 hrs`)** is unsustainable and guarantees brittle, slow CI builds.

We already proved **risk compression** works: the **4 existing E2E specs** (`~15` orchestrated `test()` blocks) **already satisfy `137` eligible TCs (`351.5 hrs` equivalent effort)** across Smoke (`24`), Sanity (`23`), and Regression (`90`).

### Where the `1,585` Eligible TCs Actually Sit (Data-Backed Funnel)

| Disposition Bucket | TC Count | Est. Hrs | Action / Engineering Strategy |
|---|---:|---:|---|
| **1. Already Mapped to Existing 4 Flows** | **137** | 351.5 | Live in `tests/e2e/01..04`. Upgrade the `11` `"Automated - Partial"` items with 1–3 assertions each. |
| **2. Duplicate / Redundant / Micro-UI Existence Checks** | **82** | 185.0 | Retire/merge (legacy 3-step vs new 4-step Employer EOI, duplicate `Role – *` / `Partner – *` steps, 1-label checks like `TC-CP-051`/`064`/`067`/`069`). |
| **3. Low-ROI Cosmetic UI / Static Copy** | **24** | 40.0 | Keep manual / visual sweep (`TC-LMSUI-*` P2/P3 alignment/hover checks, `TC-CONT-*` static regression checks). |
| **4. Parameterizable & Data-Driven Loops** | **980** | 2,621.0 | Compress ~15–25 field/CSV/filter cases into **1 parameterized test per module** (e.g. Bulk Import `TC-BI-*` CSV matrix, Cloned Admin User tabs `TC-ADMEMP`/`ADMLRN`/`ADMPTR`, form validation arrays, Payment Gateway shells). |
| **5. API Contract & Integration Suite (`request` fixture)** | **83** | 229.5 | Automate directly via HTTP API without browser overhead (`TC-INT-*` M2M tokens/scopes/webhooks, OTP/webhook negative checks). |
| **6. High-Value Pillar Expansion Next (Unmapped Smoke/Sanity/Security)** | **279** | 782.5 | Prioritize first on this branch across **Learner**, **Partner**, **Employer**, and **Shared RBAC/2FA**. |
| **Total Eligible (`+114` Excluded Manual-Only)** | **1,585** | **4,209.5** | **100% requirement traceability** in **~15–20 modular specs** instead of 1,585 fragile UI tests. |

### The Real Gap Right Now: Polarity Imbalance (Too Happy-Path Heavy)

Out of the **`137` already-mapped TCs**, coverage is heavily skewed toward positive flows:

| Pillar | Total Eligible | Already Mapped | Mapped Positive | Mapped Neg + Sec/RBAC | Unmapped Pending (Pos / Neg+Sec) |
|---|---:|---:|---:|---:|---|
| **Learner View** | **481** | **26** | 18 | 8 | `455` (`239` Pos / `216` Neg+Sec) |
| **Partner** | **704** | **84** | 80 | 4 | `620` (`330` Pos / `290` Neg+Sec) |
| **Employer** | **272** | **24** | 20 | 4 | `248` (`125` Pos / `123` Neg+Sec) |
| **Shared Platform / Admin / 2FA** | **128** | **3** | 3 | 0 | `125` (`60` Pos / `65` Neg+Sec) |
| **GRAND TOTAL** | **1,585** | **137** | **121** | **16** | **1,448** (`754` Pos / `694` Neg+Sec) |

> **Core Pitch to Management:**
> *"Mapping 1,585 cases 1-to-1 gives ~1,300 redundant UI assertions and misses critical security bugs. Instead, we already covered 137 TCs (84 Partner, 24 Employer, 26 Learner, 3 Auth) inside 4 E2E suites. On this new branch, we will finish the 11 partial assertions and add targeted **Negative, Boundary, DPDP Privacy, Payment/OJT/Assessment Rules, M2M API, and Cross-Role RBAC** packs across the 3 pillars—covering all critical P1 Smoke & Sanity risks (`279` high-value TCs + parameterized matrices) at ~10% of the effort."*

---

## 2. Pillar 1 — Learner View (`481` Eligible | `26` Mapped | `455` Pending)

### A. Already Automated (`26` Mapped + In-Code Guards)
- **Positive (`18` mapped):**
  - **Registration & Profile:** `TC-L-001` (fresh signup + Mailpit OTP), `TC-I-027` (OTP delivery), `TC-L-012` (returning OTP login), `TC-L-112` (saved State visible on profile).
  - **Discovery, Enroll & Learning:** `TC-L-023` *(Partial — Free filter)*, `TC-L-027` (keyword + Free filter), `TC-L-040` (2-step native free enroll -> My Learning), `TC-CP-138` / `TC-L-070` / `TC-I-050` (`Continue learning` + ICC LMS SSO handoff).
  - **Internships (Learner Side):** `TC-INTRN-188` (newly published listing live), `TC-INTRN-201` (`/internships/<id>` navigation), `TC-INTRN-245` (3-step Turn-on-internships opt-in + persistence), `TC-INTRN-276` (Résumé PDF upload), `TC-INTRN-220` / `TC-INTRNAPP-012` / `TC-INTRNAPP-014` (Apply -> POST `200/201` -> `Applied`), `TC-INTRN-252` (real-time Updates/status sync).
- **Negative & Security (`8` mapped + extra code checks):**
  - `TC-L-006` *(Partial client)*: Malformed email blocked on `/login` (`LoginPage.expectInvalidEmailValidation`).
  - `TC-L-018` *(Partial)* & `TC-LRNDASH-016` *(Partial)*: Unauthenticated `/dashboard` & `/admin` redirect to `/login`; plus `runApiAndGuestAuthGuards()` checks `401/403` on Learner apply endpoint (`POST /api/v1/internships/me/applications` / `InternshipApi.applyAsLearner`).
  - `TC-L-033` & `TC-I-009`: Free course shows `FREE`, no GST block, and zero payment gateway involvement.
  - `TC-L-042` *(Partial)*: Reopening enrolled course replaces Enroll CTA with `Continue learning` (blocks UI duplicate enroll).
  - `TC-CP-139`: Unpublished/unapproved course hidden from public `/catalog`.
  - `TC-INTRN-286`: Learner PII withheld from Employer view before Shortlist.
  - *(Code bonus beyond spreadsheet)*: `DashboardPage.expectOnboardingValidationOnEmptySubmit()` checks empty learner onboarding validation; `runIccSsoIntegrationSuite()` verifies `/webhooks/swayam` unsigned `401`.

### B. Finish `5` Quick-Win Partial Upgrades (Learner)
1. **`TC-L-023`** — Extend catalog check to verify Paid filter displays `PAID · ₹<amount>` vs `FREE`.
2. **`TC-L-042`** — Add direct API replay check confirming forced re-enrollment is idempotent with no duplicate record.
3. **`TC-LRNDASH-016`** — Assert login after `/login?next=/dashboard` returns directly to `/dashboard`.
4. **`TC-L-018`** — Probe an authenticated deep in-course URL while logged out to ensure no content leak.
5. **`TC-L-006`** — Parameterize edge email strings (`user.gmail.com`, `user@`, `us er@x.com`, `.user@x.com`) in one loop.

### C. High-Priority Unmapped Learner TCs to Add Next (Grouped into Compact Packs)

| Target Spec Pack | Positive TCs to Map | Negative / Security / Boundary TCs to Map | Compression Strategy |
|---|---|---|---|
| **1. Learner Auth, Catalog & Enrollment Windows** | `TC-L-032` (Paid card vs 18% GST detail parity), `TC-LRNDASH-001/002` (Dashboard tabs/Continue hero), `TC-L-057/063` (Video & progress update) | `TC-L-043/044` (Pre-open & closed enrollment blocked), `TC-I-028` (OTP expiry window), `TC-I-051` (SSO hand-off token non-reuse / requires enrollment), `TC-L-099` (DPDP notice), `TC-L-123` *(Open SIT Defect: state eligibility bypass)* | Add into `03-learner-journey` or `tests/regression/learner-core.spec.ts` as 1 parameterised block. |
| **2. Learner Assessments & Certificates** | `TC-LASMT-001` (`Register for assessment` CTA) | `TC-L-075/077/078/088` (Ineligible blocked; fail vs boundary pass mark; no cert on fail), `TC-LASMT-006/008/011` (Missing/invalid/oversized >5MB photo, State/City disabled cascade) | 1 focused `learner-assessment.spec.ts` + API seed/check. |
| **3. Learner Internships & OJT Rules** | `TC-INTRN-040/240` (100% match + prerequisite course gate met), `TC-INTRN-241` (`Save for later`), `TC-INTRNAPP-001` (`About you` snapshot) | `TC-INTRN-038/202` (Expired/withdrawn hidden), `TC-INTRN-205/259/292` (XSS & `javascript:` URL sanitization), `TC-INTRN-217/244/246` (Guest/un-opted gating), `TC-INTRN-223` (Invalid UUID 404), `TC-INTRN-248` (`Applied/Saved/Past` isolation), `TC-INTRN-258/260/261/270/271` (Char/10-city/date bounds), `TC-INTRN-277/278` & `TC-INTRNAPP-005/006/009/013` (PDF-only, 5MB cap, DPDP mask, double-submit idempotency), `TC-INTRN-287/290` (DOB/APAAR redacted & opt-out revokes search), `TC-TLNTSCH-090` *(merge dup `096`)*, `OJT-TC-029/032/039/044/045/046` (Open-app limit UI + API refusal + slot release), `TC-INTRN-160` *(Open SIT Defect: date mismatch)* | 2 clean files: `learner-internship-guards.spec.ts` + `ojt-limit-rules.spec.ts`. |
| **4. Payments, Course Tickets & Search Reviews** | `TC-LMSTKT-004/014` (Course ticket submit & thread sync), `TC-ER-S-002/017` (Enrollment review search) | `TC-I-010/011/016/058/066` (Decline/cancel retry, double-click 1 order, refund revokes partner access, unpaid partner block), `TC-CARD-012/019` / `TC-SYS-004` (PG invalid card / 3DS abort / pending state), `TC-LMSTKT-001/005/007/010/073` (Course/peer/private ticket isolation, 2MB screenshot), `TC-ER-S-010/014/021/027` (Safe chars & cross-scope search isolation), `TC-WA-007` *(Blocked/Defect late assignment)* | Combine UI PG shell negative checks; defer live 3rd-party bank/UPI ACS (`37` excluded). |

---

## 3. Pillar 2 — Partner (`704` Eligible | `84` Mapped | `620` Pending)

### A. Already Automated (`84` Mapped + In-Code Guards)
- **Positive (`80` mapped):** Covers nearly the entire happy-path creation pipeline end-to-end:
  - **Partner Onboarding -> DD -> MOU -> Admin Provisioning:** `TC-P-007`, `TC-P-009`, `TC-DD-001`, `TC-DD-004`, `TC-DD-041`, `TC-DD-052`, `TC-DD-057`, `TC-DD-060`, `TC-DD-061`, `TC-DD-063..065`, `TC-DD-068`, `TC-DD-070`, `TC-DD-076`, `TC-DD-082`, `TC-DD-089`, `TC-DD-092`, `TC-DD-098`, `TC-DD-100`.
  - **Course Proposal -> PIC Screening -> Detailed 10-Tab Builder -> Admin Approve/Schedule/Publish:** `TC-CP-001..008`, `TC-CP-020`, `TC-CP-024`, `TC-CP-030..032`, `TC-CP-036..038`, `TC-CP-044..045`, `TC-CP-047..049`, `TC-CP-051..052`, `TC-CP-058`, `TC-CP-064..065`, `TC-CP-067..070`, `TC-CP-094..095`, `TC-CP-106..111`, `TC-CP-116..118`, `TC-CP-125..127`, `TC-CP-129`, `TC-CP-134..137`, `TC-CP-140`, `TC-CP-142..143`, `TC-CP-145`, `TC-PC-001`, `TC-PC-009`, `TC-PC-022`, `TC-PC-028`, `TC-PC-065`, `TC-PC-071`, `TC-P-021`.
  - *(Why `80` TCs mapped to just `01-partner-journey`)*: Most of `TC-CP-*` and `TC-DD-*` are micro-steps inside the single E2E wizard (`PartnerPage.completeDueDiligence5Steps`, `PartnerPage.proposeCourse5Steps`, `PartnerPage.fillDetailedCourse10Tabs`).
- **Negative & Security (`4` mapped + extra code checks):**
  - `TC-P-001` *(Partial)*: Blank Step 1 `/eoi` blocks progression.
  - `TC-DD-005` *(Partial)*: EOI carried-forward org details rendered in DD Step 1 (editable check pending).
  - `TC-CM-002` *(Partial)*: Partner opens `/partner/courses` cleanly (negative cross-partner check pending).
  - `TC-CP-132`: Pre-publish course is NOT visible in `/catalog` before Admin Publish.
  - *(Code bonuses beyond spreadsheet)*: `partnerCourseFlow.ts` line 251 asserts Partner has NO self-publish `Publish` button (`TC-P-024`), and `runApiAndGuestAuthGuards()` checks unauthenticated `updateCourseEditPolicy` `401/403`.

### B. Finish `3` Quick-Win Partial Upgrades (Partner)
1. **`TC-P-001`** — Assert inline required messages across all 7 Step-1 `/eoi` fields on empty click.
2. **`TC-DD-005`** — Assert `disabled` / `readonly` state on EOI-carried fields in DD Step 1.
3. **`TC-CM-002`** — Verify Partner B cannot view/manage Partner A's course slug (`TC-CM-005`, `TC-P-037/038`).

### C. High-Priority Unmapped Partner TCs to Add Next (`620` Pending -> 5 Focused Packs)

| Target Spec Pack | Positive TCs to Map | Negative / Security / Boundary TCs to Map | Compression Strategy |
|---|---|---|---|
| **1. Partner EOI, DD & Course Proposal Negative Matrix** | `TC-CP-029/146` (Rejection note shared & workflow stops), `TC-CP-093` (9 sections), `TC-CM-022/038/042` (Change request persist & optimistic lock) | `TC-P-002/074/075/076` (Invalid `+91` phone, decimals, bad URL, duplicate partner email), `TC-DD-036/040/045/069/103/104/106/107/109` (CIN/CA/date/3rd-party validation), `TC-PC-036/066/078` (Whitespace reviewer creds, MM/YYYY, error clear), `TC-P-024/037/038` (No self-publish & cross-partner report IDOR), `TC-CM-005/006/033` (Locked course fields & nodal scoping), `TC-ADM-DEC-013` / `TC-CIN-002` *(Open SIT Defects)* | **1 parameterized form-validation spec** (`partner-negative-matrix.spec.ts`) covering 40+ manual field TCs via data tables. |
| **2. Partner M2M API, SSO Credentials & Test Drive (`77` TCs)** | `TC-INT-002/007/010/014` (Test course & learner), `TC-INT-024/037` (SSO & scoped API creds), `TC-INT-056/057` (End-to-end Test Drive), `TC-INT-069` (Completion API idempotency) | `TC-INT-022/023/027` (5-min SSO expiry, single-use link, bad redirect URL), `TC-INT-039/040/041/049/050` (Read/write scope enforcement, zero-scope reject, secret rotation/revoke), `TC-INT-058/072/073` (M2M token missing/invalid creds -> `401/403`) | **1 pure API/Test-Drive spec** (`partner-m2m-api.spec.ts`) via Playwright `request` — runs in seconds instead of `219.5` manual UI hours! |
| **3. Offers & Concessions (`34` TCs)** | `TC-OFR-001/008` (Fee model + discount target) | `TC-OFR-002/013/019/022/023` (₹0 paid course block, open sub-form lock, cross-partner/learner unauthorized block, mid-payment offer lock vs stale modal refresh) | 1 concise `partner-offers.spec.ts`. |
| **4. Nodal Agency Management (`47` TCs)** | `TC-NA-001/002/028/029` (Create Nodal, activate login, add login) | `TC-NA-008/012/022/023/025/032/033/038` (Duplicate email, XSS, pre-activation assign/login block, Partner self-activation block, scoped 2FA/login revoke, assigned agency scoping), `TC-NA-011` *(Open SIT Defect)* | 1 consolidated lifecycle + negative `nodal-agency.spec.ts`. |
| **5. Admin Bulk Import & Assessments (`103` TCs -> Data-Driven)** | `TC-BI-001/002/040/042/076`, `TC-ASMT-004` (Templates, new learner CSV, history, completion-confirmed gate) | `TC-BI-041/077` (Existing email / dup APAAR dedup + CSV column rule array), `TC-ASMT-001/005/019` (Admin-only RBAC, progress `%` 1–100 cutoff, date filter CSV export — *Open SIT Defect `TC-ASMT-019`*), `TC-LMSTKT-051/058` (CSRF protection) | Upload 1 valid + 1 invalid CSV covering all `79` `TC-BI-*` field assertions in **2 tests**. |

---

## 4. Pillar 3 — Employer (`272` Eligible | `24` Mapped | `248` Pending)

### A. Already Automated (`24` Mapped + In-Code Guards)
- **Positive (`20` mapped):**
  - **4-Step Employer EOI (`/eoi/employer`) + Onboard:** `TC-INTRN-079`, `TC-INTRN-084`, `TC-INTRN-086` *(Partial)*, `TC-INTRN-090`, `TC-INTRN-095`, `TC-INTRN-098`, `TC-INTRN-105`, `TC-INTRN-106`, `TC-INTRN-113`, `TC-TLNTSCH-005` *(Partial)*.
  - **Internship Listing + Publish + Applicant Shortlist/Contact/Offer:** `TC-INTRN-071`, `TC-INTRN-161`, `TC-INTRN-178`, `TC-EMPREVW-007`, `TC-EMPSHRT-001..002`, `TC-EMPSHRT-006` *(Partial)*, `TC-EMPSHRT-009`, `TC-EMPSHRT-012`, `TC-INTRN-157`.
- **Negative & Privacy (`4` mapped):**
  - `TC-INTRN-077`: Public email domains (`@gmail.com`) blocked on `/eoi/employer` Step 1 (`EmployerPage.ts` line 232).
  - `TC-EMPREVW-006` & `TC-TLNTSCH-086`: DPDP PII shield hides candidate email/phone before Shortlist and reveals after Shortlist + `Show contact`.
  - `TC-EMPSHRT-003`: `Show contact` audited contact reveal (`HTTP 200`, `Each view is recorded.`).

### B. Finish `3` Quick-Win Partial Upgrades (Employer)
1. **`TC-TLNTSCH-005`** — Verify Talent Search helper text (`On for this employer...`) and reload persistence after Save.
2. **`TC-INTRN-086`** — Add `Public Limited Company` toggle verification alongside `Sole Proprietorship` and `Private Limited Company`.
3. **`TC-EMPSHRT-006`** — Verify `'Joined'` option and `Escape` close behavior in Decision status combobox.

### C. High-Priority Unmapped Employer TCs to Add Next (`248` Pending -> Retire Legacy v1 + 3 Packs)

> **Immediate Cleanup Rule:** **Merge/retire the `~37` legacy 3-step EOI TCs (`TC-INTRN-001..037`: `Internship - EOI - Organisation / Person / Review & Submit`)** where already superseded by the 4-step EOI (`/eoi/employer`, `TC-INTRN-073..105`), keeping only unique negative rules (XSS, rapid double-click idempotency `TC-INTRN-036`) inside the v2 negative matrix.

| Target Spec Pack | Positive TCs to Map | Negative / Security / Boundary TCs to Map | Compression Strategy |
|---|---|---|---|
| **1. Employer EOI, Listing & Profile Negative Matrix** | `TC-INTRN-039/044` (Prerequisite course rules: ALL vs ANY ONE), `TC-INTRN-043` (Logo upload) | `TC-INTRN-087..089` (CIN 21-char, PAN 10-char, TAN 10-char format), `TC-INTRN-092..094` (Mandatory PDF-only, >5MB size cap), `TC-INTRN-108` (**1-year EOI rejection lockout**), `TC-INTRN-012/027/052/072/138` (XSS & `javascript:` protocol neutralization), `TC-INTRN-049` (Org Name/Legal/Sector strictly read-only), `TC-INTRN-042/056/061/158` (Chronological close date, Role mandatory, Skills min 1 / max 8), `TC-INTRN-036` (Double-click submit idempotency), `TC-INTRN-176/177` (Listing rejection modal & reason banner) | **1 parameterized form-validation spec** (`employer-negative-matrix.spec.ts`). |
| **2. Applicant Rejection (`Not selected`) & Lifecycle** | `TC-NOTSEL-001/008` (`Not selected...` modal, payload, loading/idempotency), `TC-EMPREVW-001` (Requirement match ranking) | `TC-NOTSEL-006` (XSS in rejection reason), `TC-NOTSEL-010` (Learner `'Past'` tab displays `'Not selected'` + reason sync) | Add as a secondary applicant branch inside `employer-hiring-negatives.spec.ts`. |
| **3. Talent Search Gating, PII Redaction & Quotas** | `TC-TLNTSCH-001/002/048/049/102` (Global toggle persist, multi-city filter, auto-enable when listing live, interest -> `'Applied'` sync) | `TC-TLNTSCH-008/010` (Blocked when global Off or per-employer Off), `TC-TLNTSCH-029` (API omits email/phone/DOB/social before apply), `TC-TLNTSCH-045/046` (`Unsubscribed` badge — *Open SIT Defect `TC-TLNTSCH-045`*), `TC-TLNTSCH-047/095` (No live internship empty state), `TC-TLNTSCH-108` (Read-only immutable audit log) | 1 focused `employer-talent-search.spec.ts` (merges dup `TC-TLNTSCH-046/094` & `090/096`). |

---

## 5. Cross-Pillar Platform Gates (`128` Eligible | `3` Mapped | `125` Pending)

Currently, **only `TC-2FA-001`, `TC-2FA-002`, `TC-2FA-007` are mapped** in this bucket (zero mapped Negative RBAC/2FA/End-Partnership TCs in the workbook, aside from unauthenticated API `401/403` and guest `/admin` redirects in `learnerJourneyFlow.ts`).

| Security / Governance Pack | Positive TCs to Map | Critical Negative / RBAC / DPDP TCs to Map | Compression Strategy |
|---|---|---|---|
| **1. Cross-Role RBAC & 2FA Guard Matrix** | `TC-2FA-031` (Recovery code download), `TC-P-072` *(Open SIT Defect: org profile/user)* | `TC-P-058/059/060/068` (Full matrix: Guest, Learner, Partner, HEI, PIC, Employer, Admin cross-portal & API access blocked), `TC-2FA-009/016/021` (Expired TOTP rejected; direct URL cannot bypass 2FA; *Open SIT Defect: secret exposure*), `OJT-TC-002/003` (Partner cannot see/save OJT rules via UI or API) | **1 multi-context RBAC loop spec** (`rbac-security-matrix.spec.ts`) — replaces 35+ separate permission TCs! |
| **2. Partner Lifecycle (`End / Resume Partnership`) & Admin Users** | `TC-ENDPART-001/003/015` (Baseline -> destructive modal -> Resume restores access), `TC-ADMLRN-013` (`Unblock enrollments`), `TC-ADMEMP/LRN/PTR-001` (User search — 1 parameterized helper) | `TC-ENDPART-004/009/011` (Exact slug gate, session/login termination, API/webhook revocation), `TC-ADMEMP/PTR-015` (`Remove access`), `TC-ADMLRN-012` (`Block enrollments`), `TC-ADMEMP-016` / `TC-ADMLRN-014` (`Erase account` DPDP confirmation), `TC-ADMEMP/PTR-012/013` (Reset 2FA invalidates secret) | Consolidate `81` Admin Users + End Partnership TCs into 2 specs (`admin-user-governance.spec.ts` & `end-partnership.spec.ts`) instead of 3 cloned copies! |

---

## 6. Recommended Execution Roadmap on Branch `feat/three-pillar-tc-mapping`

1. **Sprint 1 — Zero-Risk Foundation (11 Partials + Cross-Role RBAC Matrix):**
   - Upgrade all `11` `"Automated - Partial"` assertions inside existing Page Objects (`EmployerPage`, `PartnerPage`, `DashboardPage`, `CatalogPage`, `LoginPage`).
   - Add `tests/security/rbac-and-2fa-matrix.spec.ts` (`TC-P-058/059/060/068`, `TC-2FA-009/016/021`, API authz).
2. **Sprint 2 — 3-Pillar Negative & Boundary Parameterized Packs:**
   - Add `partner-negative-matrix.spec.ts`, `employer-negative-matrix.spec.ts` (including Rejection `TC-NOTSEL-*` + `1-yr lockout`), and `learner-internship-ojt-guards.spec.ts` (Closed enrollments, OJT limits, DPDP redaction, XSS, 5MB/PDF bounds).
3. **Sprint 3 — High-ROI Isolated Feature Packs (API-First + Data-Driven):**
   - `partner-m2m-api.spec.ts` (`request` context for `TC-INT-*`), `partner-offers-nodal.spec.ts` (`TC-OFR-*`, `TC-NA-*`), `admin-bulk-import-assessments.spec.ts` (CSV matrix + `TC-ASMT-*`), and `employer-talent-search.spec.ts` (`TC-TLNTSCH-*`).
4. **Update Traceability Ledger (`SWAYAM_Plus_Automated_Mapped_Test_Cases.xlsx`):**
   - Mark merged/retired duplicates as `"Consolidated into [Parent TC/Spec]"` and cosmetic P2/P3 as `"Manual / Visual Only"` so management sees **100% disposition of all 1,699 test cases** without writing 1,585 brittle scripts.
