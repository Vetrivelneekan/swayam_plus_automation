# SWAYAM Plus — Playwright + TypeScript Automation Framework

Playwright + TypeScript automation framework aligned with the **SWAYAM Plus Proposed Architecture** (`swayam-plus-architecture-proposed`), covering **3-Pillar End-to-End Journeys** (Partner, Employer, Learner), **305 Consolidated CTC Traceability**, **API Contract Smoke**, and **Zero-Write Production Verification**.

See [SWAYAM_PLUS_ARCHITECTURE_PROPOSED.md](docs/SWAYAM_PLUS_ARCHITECTURE_PROPOSED.md) for the full architecture blueprint, locator/sync rules, storageState lifecycle, dependencies, and TC mapping guide.

## Key Endpoints (`package.json`)

- **`npm run ctc`** — Full 305-CTC consolidated suite (`01..03` + `ctc-01..12`), producing Playwright HTML report + `reports/ctc-coverage-latest.csv` & `.json`.
- **`npm run ctc:smoke`** — Consolidated P1 `@smoke` core journeys & critical gates (`26` Playwright tests).
- **`npm run ctc:sanity`** / **`npm run ctc:regression`** — `@sanity` boundary/RBAC matrix and `@regression` deep checks.
- **`npm run api:smoke`** / **`npm run api`** — Parallel API contract smoke (`tests/api/smoke/`) and per-role API boundary suites (`tests/api/`).
- **`npm run prod:verify`** — Read-only production verification profile (`prodReadOnly.fixture.ts` aborts any non-`GET`/`HEAD` write request to `BASE_URL`).
- **`npm run tc:audit`** — Mandatory TC-ID traceability check verifying every test carries valid `[CTC-...]` IDs and 0 Automated catalog cases are unmapped.
- **`npm run partner` / `employer` / `learner` / `e2e`** — Pillar-specific and overall closed-loop workflows.
- **`npm run partners:end-test`** (`--dry-run` supported) — Ends all active synthetic `Test Partner` partnerships via Admin portal to keep Preprod clean.
- **`npm run auth:admin`** — Interactive Admin OTP + 2FA session capture when expired.
- **`npm run typecheck`** — Strict TypeScript check (`tsc --noEmit`).

## Architecture Structure

```text
swayam_plus_automation/
├── src/
│   ├── api/                 # BaseApi (assertJsonContract), CourseApi, DomainApi, PartnerApi, InternshipApi, MailpitApi
│   ├── components/common/   # Header & Footer shared UI components
│   ├── fixtures/            # app.fixture.ts (DI), auth.fixture.ts (storageState), prodReadOnly.fixture.ts (zero-write)
│   ├── models/              # course.ts (CourseCardMetadata, PricingGstBreakdown, EnrollmentWindowInfo) & types.ts
│   ├── pages/               # BasePage (EN locator strategy, waitForApiData, isVisibleWithin) & portal Page Objects
│   ├── test-data/           # ctcCatalog.json (305 TCs), staticData.ts (named seeded targets), factory.ts
│   ├── utils/               # DomainAssertions, CleanupRegistry, CustomReporter, CtcReportBuilder, EnvUtil, TotpStore
│   └── workflows/           # End-to-end orchestration (partner, employer, learner, fullPlatformFlow)
├── tests/
│   ├── setup/               # auth.setup.ts (storageState verification)
│   ├── api/                 # smoke/, partner/, admin/, learner/ API contract & boundary specs
│   ├── prod-verify/         # prod-readonly.spec.ts (read-only post-deployment suite)
│   └── e2e/                 # Core Pillar specs (01..03) + 12 CTC module specs (ctc-01..12) + expanded packs
├── scripts/                 # run-checklist.mjs, audit-tc-mapping.mjs, end-test-partners.mjs, auth-role-interactive.mjs
├── docs/                    # SWAYAM_PLUS_ARCHITECTURE_PROPOSED.md, THREE_PILLAR_AUTOMATION_STRATEGY.md
├── Jenkinsfile
├── playwright.config.ts     # locale: 'en-IN', timezoneId: 'Asia/Kolkata', project routing
└── tsconfig.json            # strict TypeScript + @path aliases
```
