# SWAYAM Plus — Playwright + TypeScript Test Automation Framework

Scalable, layered UI & API automation framework built per the **Swayam Plus – Test Automation Framework Approach & Architecture Document**.

## Endpoints (npm scripts)

| Command | Purpose |
|---|---|
| `npm run test:smoke` | **Learner Smoke & Sanity:** public site & ICC course checks, login email validation, **brand-new Learner signup via Mailpit OTP**, onboarding validations, profile fill, catalog search & free course enrollment + custom HTML/JSON report |
| `npm run test:e2e` | **Full E2E Sequential Workflows:** Course approval/publish visibility (`Partner → PIC → Admin → Live /catalog`) and Employer internship hiring cycle (`Listing → Admin Publish → Learner Apply → Shortlist → PII → Offer → Talent Search`) |
| `npm run test:api` | Service-level API smoke & auth boundary tests (`partner`, `admin`, `learner`, `health`) |
| `npm run test:regression` | Role-level UI suites (`learner`, `partner`, `admin`, `nodal`, `pic`, `employer`) |
| `npm run auth:setup` | Authenticates static role accounts once & stores `playwright/.auth/<role>.json` |
| `npm run test:analysis` | Optional route/asset diagnostics (e.g., broken images) |
| `npm run typecheck` | Strict TypeScript verification (`tsc --noEmit`) |
| `npm run report` | Opens Playwright HTML report (`playwright-report/`) |

## Project Structure

```text
swayam_plus/
├── src/
│   ├── api/            # BaseApi, MailpitApi, CourseApi, DomainApi, PartnerApi, InternshipApi
│   ├── components/     # Common Header & Footer components
│   ├── pages/          # BasePage + Login, Home, Catalog, CourseDetails, Dashboard, Partner, Admin, Nodal, PIC, Employer
│   ├── fixtures/       # app.fixture.ts (DI) & auth.fixture.ts (isolated role contexts)
│   ├── models/         # Strict TypeScript interfaces
│   ├── utils/          # EnvUtil, CryptoUtil, TotpUtil, PdfUtil, CustomReporter
│   └── test-data/      # staticData.ts & Faker factory.ts
├── tests/
│   ├── setup/          # auth.setup.ts (storageState creation)
│   ├── ui/             # e2e/, learner/, partner/, admin/, nodal/, pic/, employer/
│   ├── api/            # smoke/, partner/, admin/, learner/
│   └── analysis/       # route-audit.spec.ts
├── Jenkinsfile         # CI/CD pipeline (smoke/api/regression/e2e/all)
├── .env.example        # Environment template (NO secrets!)
├── playwright.config.ts
└── tsconfig.json
```

## Quick Start

```bash
npm install
npx playwright install chromium
cp .env.example .env
# Fill in MAILPIT_USER, MAILPIT_PASSWORD (and STATIC_ADMIN_EMAIL / optional TOTP_SECRET_*)
npm run typecheck
npm run test:smoke
```

## Two-Factor Authentication (TOTP) Strategy
- **Local interactive runs (`INTERACTIVE_2FA=true`):** Leave `TOTP_SECRET_<ROLE>` blank — the framework pauses and prompts you in the terminal whenever a mandatory 2FA screen appears.
- **CI / Jenkins runs (`INTERACTIVE_2FA=false`):** Inject Base32 `TOTP_SECRET_<ROLE>` via Jenkins Credentials so `otpauth` generates 6-digit codes automatically.
- **Static vs Fresh Accounts:** Static role accounts live in `.env` (`STATIC_*_EMAIL`) and persist session cookies in `playwright/.auth/*.json` (gitignored). Smoke/sanity tests always generate fresh dynamic `pw-<runId>` accounts via Faker.

## Reporting & Debugging
Every run automatically generates:
- **Playwright HTML Report:** `playwright-report/index.html` (traces, videos, failure screenshots)
- **Custom Summary Report:** `reports/swayam-summary-latest.html` & `.json` (pass/fail/skip counts, requirement IDs `[REQ-*]`, error snippets, embedded failure screenshots)
- **Optional Allure:** Add `allure-playwright` if Allure server publishing is desired.

## Preprod Automation Rules Built In
- Runs desktop viewports at **`1920×1080`** to avoid navbar Search occlusion at `1440×900`.
- Uses `getByRole(..., { exact: true })` for short avatar initials (`GG`, `KL`, `KP`, `KE`).
- Handles Radix `[role="combobox"]`, `[role="switch"]`, and ARIA `<dialog>` cleanly (no hidden `<select>` traps).
- Label-scoped PDF uploads in `EmployerPage` avoid the `/eoi/employer` Step 3 DOM file-input shift.
- Condition-based `expect.poll()` handles brief ISR/cache lag after publishing courses/listings (zero unnecessary `waitForTimeout`).
- Host-rewriting helper maps production Mailpit links back to `BASE_URL`.

## Security
- `.env`, `playwright/.auth/`, `reports/`, `playwright-report/`, and `test-results/` are strictly excluded by `.gitignore`.
- Never commit passwords, OTPs, Mailpit credentials, or TOTP secrets.
