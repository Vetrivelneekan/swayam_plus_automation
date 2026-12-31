# SWAYAM Plus — Test Automation Framework Architecture & Traceability Guide

**Branch:** `swayam-plus-architecture-proposed`
**Stack:** Playwright Test + TypeScript (Strict Mode) + Jenkins CI/CD
**Scope:** End-to-End 3-Pillar Journeys (Partner, Employer, Learner), Nodal Agency & PIC Governance, Course Discovery/GST, Public Portal, LMS APIs, Mandatory TC-ID Traceability (`305` Consolidated TCs), API Contract Smoke, and Zero-Write Production Verification.

---

## 1. Architecture Review Alignment (Addressing Architect Comments #0–#10)

| Review Topic | Concrete Implementation in This Repository |
| --- | --- |
| **#1 Domain Models (`src/models/`)** | [`src/models/course.ts`](../src/models/course.ts) & [`src/models/types.ts`](../src/models/types.ts) model `CourseCardMetadata`, `CourseDetailMetadata`, `PricingGstBreakdown` (`inclusive` / `exclusive` / `none` 18% GST), `EnrollmentWindowInfo`, `SeededCourseRef`, and `ApiContractMismatch`. Paired with [`src/utils/DomainAssertions.ts`](../src/utils/DomainAssertions.ts). |
| **#2 Locator Strategy & EN Locale** | SWAYAM Plus is a 12-language SPA with zero app `data-testid` hooks. Tests explicitly lock `locale: 'en-IN'` & `timezoneId: 'Asia/Kolkata'` in [`playwright.config.ts`](../playwright.config.ts) and follow the documented 3-tier order in [`src/pages/BasePage.ts`](../src/pages/BasePage.ts): **1. Role/Label/Placeholder → 2. Semantic CSS/Href → 3. English visible text fallback**. |
| **#3 API Contracts & UI Fallback** | [`src/api/BaseApi.ts`](../src/api/BaseApi.ts) implements `assertJsonContract(...)` failing with endpoint URL, expected schema vs actual keys, and UI-only fallback guidance. Verified via [`tests/api/smoke/api-contract.smoke.spec.ts`](../tests/api/smoke/api-contract.smoke.spec.ts), `tests/api/{partner,admin,learner}/`. |
| **#4 StorageState Lifecycle Design** | Documented lifecycle (OTP + TOTP bootstrap → `playwright/.auth/<role>.json` → server `?stale=1` detection → Mailpit/TotpStore auto-refresh → fast-fail Admin 2FA instruction) implemented in [`src/fixtures/auth.fixture.ts`](../src/fixtures/auth.fixture.ts), [`tests/setup/auth.setup.ts`](../tests/setup/auth.setup.ts), and [`scripts/lib/admin-auth.mjs`](../scripts/lib/admin-auth.mjs). |
| **#5 Seeded Data, Cleanup & Dates** | [`STATIC_DATA.seeded`](../src/test-data/staticData.ts) names stable Free, Paid, Credit-Eligible, Partner-Hosted, Closed-Enrollment, and Collection references. [`src/utils/CleanupRegistry.ts`](../src/utils/CleanupRegistry.ts) + [`scripts/end-test-partners.mjs`](../scripts/end-test-partners.mjs) (`npm run partners:end-test`) purge synthetic Test Partners, courses, and credentials. Date assertions check format and `opens <= closes` chronological order via `DomainAssertions.assertEnrollmentWindowOrder`. |
| **#6 Parallel vs Sequential Model** | Stateful multi-role workflows (`e2e`, `partner`, `employer`, `ctc`) execute serially (`workers: 1`, `fullyParallel: false`) to prevent OTP/2FA login lockouts on shared role accounts. Stateless read-only suites (`api-smoke`) run in parallel (`workers: 2`, `fullyParallel: true`), and `buildRunCode(testInfo.parallelIndex)` generates worker-unique IDs. |
| **#7 Mandatory TC-ID Tagging & CSV** | Every test carries `[CTC-...]` IDs verified at build/CI time by `npm run tc:audit` ([`scripts/audit-tc-mapping.mjs`](../scripts/audit-tc-mapping.mjs)). Reporter emits [`reports/ctc-coverage-latest.csv`](../reports/ctc-coverage-latest.csv) & `.json` alongside Playwright's HTML report (`playwright-report`). `CUSTOM_HTML_REPORT=false` holds custom HTML generation in CI per review guidance. |
| **#8 SPA `waitForResponse` Sync** | [`BasePage.waitForApiData()`](../src/pages/BasePage.ts) standardizes `page.waitForResponse(...)` waiting for client-rendered SPA data hydration rather than arbitrary `waitForTimeout()` calls or element-only waits. Zero `@ts-ignore` / `@ts-expect-error` suppressions remain. |
| **#9 Read-Only Prod Profile** | [`src/fixtures/prodReadOnly.fixture.ts`](../src/fixtures/prodReadOnly.fixture.ts) + [`tests/prod-verify/prod-readonly.spec.ts`](../tests/prod-verify/prod-readonly.spec.ts) (`npm run prod:verify`) enforce a network route guard that aborts and fails any non-`GET`/non-`HEAD` request to `BASE_URL`. |
| **#10 Dependencies & Workarounds** | Explicitly documented in Section 6 below. |

---

## 2. Layered Framework Architecture

```text
swayam_plus_automation/
├── src/
│   ├── api/                 # BaseApi (assertJsonContract), CourseApi, DomainApi, PartnerApi, InternshipApi, MailpitApi
│   ├── components/common/   # Reusable Header & Footer page fragments
│   ├── fixtures/            # app.fixture.ts (DI), auth.fixture.ts (storageState), prodReadOnly.fixture.ts (zero-write guard)
│   ├── models/              # course.ts (CourseCardMetadata, PricingGstBreakdown, EnrollmentWindowInfo) & types.ts
│   ├── pages/               # BasePage (EN locator tiers + waitForApiData + isVisibleWithin) & portal Page Objects
│   ├── test-data/           # ctcCatalog.json (305 TCs), staticData.ts (named seeded targets + API patterns), factory.ts
│   ├── utils/               # DomainAssertions, CleanupRegistry, CustomReporter, CtcReportBuilder, EnvUtil, TotpStore
│   └── workflows/           # Cross-portal business orchestration (partnerCourseFlow, employerInternshipFlow, learnerJourneyFlow)
├── tests/
│   ├── setup/               # auth.setup.ts (StorageState verification)
│   ├── api/                 # Contract smoke & service boundaries (smoke/, partner/, admin/, learner/)
│   ├── prod-verify/         # Read-only post-deployment suite (prod-readonly.spec.ts)
│   └── e2e/                 # 3 Core Pillar journeys (01..03), CTC Modules (ctc-01..12) & expanded packs
└── scripts/                 # run-checklist.mjs, audit-tc-mapping.mjs, end-test-partners.mjs, auth-role-interactive.mjs
```

---

## 3. Understandable Test Case Traceability & Mapping Flow

Every test maps deterministically from requirement catalog to execution report:

```text
Master Consolidated Catalog (305 TCs: src/test-data/ctcCatalog.json)
  ├── 250 Automated          ──► Tagged in tests/ via [CTC-XXX-NNN] + @smoke / @sanity / @regression
  ├──  53 External Blocked   ──► Documented reason (PG 3DS/UPI, external Moodle LMS webhooks, DigiLocker, SSO)
  └──   2 Manual Only        ──► Visual XFA / manual brand compliance
          │
          ▼  Pre-run gate: `npm run tc:audit` (0 untagged tests, 0 unknown IDs, 0 unmapped Automated TCs)
          │
          ▼  Execution: `npm run ctc` / `npm run ctc:smoke` / `npm run api:smoke` / `npm run prod:verify`
          │
          ▼  Outputs:
             • playwright-report/index.html      (Standard Playwright interactive report & traces)
             • reports/ctc-coverage-latest.csv   (Monthly Pravartak TC-ID coverage CSV)
             • reports/ctc-coverage-latest.json  (Machine-readable 305-TC matrix)
```

---

## 4. StorageState & Authentication Lifecycle

1. **Bootstrap:** Mailpit REST API retrieves 6-digit email OTPs (`MailpitApi.ts`); TOTP secrets (`TotpStore` or `process.env.TOTP_SECRET_<ROLE>`) generate authenticator codes (`TotpUtil.ts`). Admin sessions with hardware/personal MFA bootstrap once interactively via `npm run auth:admin`.
2. **Persistence:** Playwright saves isolated role storage states under `playwright/.auth/<role>.json` (`learner`, `partner`, `nodal`, `pic`, `employer`, `admin` — gitignored).
3. **Validation & Recovery:** `ensureLiveRoleSession()` visits a **protected** route (e.g., `/dashboard`, `/partner`, `/admin`) to detect cookie expiry or server-side `?stale=1` revocation. Non-admin roles auto-refresh via Mailpit + `TotpStore`; expired Admin sessions fail fast before mutating tests run, prompting `npm run auth:admin`.
4. **Parallel Isolation Model:** Shared accounts lock under concurrent OTP/2FA logins. Dependent business journeys (`e2e`, `partner`, `employer`, `ctc`) therefore run serially (`workers: 1`), whereas stateless read-only API/guest suites (`api-smoke`) run concurrently (`workers: 2`) using `buildRunCode(testInfo.parallelIndex)`.

---

## 5. Locator, Sync & Test Data Standards

- **Strict English Locale:** `playwright.config.ts` locks `locale: 'en-IN'` so visible fallback regexes stay stable regardless of host OS locale.
- **Locator Priority (`BasePage.ts`):**
  1. `getByRole(...)` / `getByLabel(...)` / `getByPlaceholder(...)`
  2. Semantic CSS/attributes (`button[role="checkbox"]`, `a[href^="/courses/"]`)
  3. Visible English text (last resort, encapsulated inside Page Objects — never in specs)
- **SPA Data Synchronization:** Use `BasePage.waitForApiData(pattern, action)` (`page.waitForResponse`), `BasePage.isVisibleWithin(locator, timeoutMs)` (`locator.waitFor`), and `BasePage.waitForPublishedPage(route, regex)` (ISR polling). Avoid `page.waitForTimeout()` and avoid TypeScript `@ts-ignore` / `@ts-expect-error` suppressions.
- **Date-Dependent Assertions:** Never assert brittle calendar dates; use `DomainAssertions.assertEnrollmentWindowOrder()` to verify format and `opens <= closes` ordering.
- **Shared Environment Cleanup:** All synthetic entities use unique Faker/sequenced `Test Partner ... <runCode>` names; `npm run partners:end-test` ends synthetic Test Partners cleanly via Admin portal and prunes local caches.

---

## 6. Assumptions, Dependencies & Workarounds (Balaji Comment #10)

| Dependency | Impact / Constraint | Adopted Workaround |
| --- | --- | --- |
| **OTP & 2FA Session Longevity** | Preprod enforces 2FA on Partner/PIC/Employer/Admin and short session lifetimes (`?stale=1`); unattended CI fails without persistent tokens. | Mailpit basic-auth inbox + `TotpStore` auto-refresh for automated roles; explicit dev ask for long-lived service accounts / fixed test OTP; fast-fail `npm run auth:admin` guard locally. |
| **Undocumented Internal SPA APIs** | Backend `/api/v1/*` payloads belong to the Next.js SPA and can shift without notice. | `BaseApi.assertJsonContract()` checks schema explicitly and prints UI-only fallback guidance; critical flows run through UI workflows as primary verification. |
| **Seeded Reference Courses & Shared Preprod Data** | Shared Preprod catalog/state is modified by multiple testers and automated runs. | Named `STATIC_DATA.seeded.*` references overridable via `.env`, ISR-tolerant polling (`waitForPublishedPage`), and `npm run partners:end-test` teardown. |
| **Third-Party External Gateways** | Razorpay/CCAvenue 3DS/UPI, partner Moodle/SCORM webhooks, GST/e-Invoicing, DigiLocker/ABC, and MeriPehchaan live logins cannot be driven deterministically without external sandboxes. | Tracked explicitly as `53 External Blocked` in `ctcCatalog.json` + checkout/boundary assertions verified right up to the external gateway/SSO boundary. |
| **Safe Production Read-Only Accounts** | Production environments must never receive synthetic writes or test applications. | `npm run prod:verify` (`prodReadOnly.fixture.ts`) hard-aborts every non-`GET`/non-`HEAD` request to `BASE_URL`. |
