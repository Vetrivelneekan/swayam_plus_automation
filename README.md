# SWAYAM Plus — Playwright + TypeScript Automation Framework

Clean, modular end-to-end Playwright TypeScript suite covering **Partner Onboarding & Course Publishing**, **Employer Onboarding & Internship Hiring**, **Unified Learner Enrollment & Application**, **ICC Partner LMS SSO**, and **API Auth Boundaries** on SWAYAM Plus Preprod.

## Endpoints (`package.json`)

- **`npm run e2e`** — **Overall End-to-End Cycle:** API/Guest guards -> Fresh Partner + Course Publish -> Fresh Employer + Internship Publish -> Unified Fresh Learner enrolls in Partner Course till `Continue learning` (+ ICC SSO) & applies to Employer Internship till Shortlisted/Offered.
- **`npm run partner`** — **Exclusive Partner Journey:** Fresh Partner (`/eoi` -> DD -> MOU -> Onboard -> 2FA) -> Course Proposal -> PIC -> Admin Publish -> Fresh Learner enrolls till `Continue learning` & LMS redirect.
- **`npm run employer`** — **Exclusive Employer Journey:** Fresh Employer (`/eoi/employer` w/ 4 PDFs -> Onboard -> 2FA) -> Listing -> Admin Publish -> Fresh Learner turns on internships & applies -> PII mask -> Shortlist -> Show contact -> Offered.
- **`npm run learner`** — **Exclusive Learner Journey:** Guest/OTP/Onboarding validations -> Catalog search & Free enroll till `Continue learning` -> `Turn on internships` + Resume + Apply to Internship.
- **`npm run auth:admin`** — Refresh Admin session (Mailpit OTP automatic + 2FA prompt when expired).
- **`npm run typecheck`** — Run `tsc --noEmit`.

See [COMMANDS_GUIDE.md](COMMANDS_GUIDE.md) for optional flags (`--headless`, `--no-open`, `--reuse`).

## Structure

```text
swayam_plus_automation/
├── src/
│   ├── api/            # BaseApi, MailpitApi, CourseApi, DomainApi, PartnerApi, InternshipApi
│   ├── components/     # Header & Footer components
│   ├── pages/          # Page Objects (Login, Home, Catalog, CourseDetails, Dashboard, Partner, Pic, Employer, Admin)
│   ├── workflows/      # Reusable Partner/Course, Employer/Internship, Learner/API/ICC orchestration
│   ├── fixtures/       # app.fixture.ts & auth.fixture.ts (isolated per-role browser contexts)
│   ├── models/         # TypeScript domain interfaces
│   ├── utils/          # EnvUtil, AccountStore, TotpUtil, TotpStore, PdfUtil, RunState, CustomReporter
│   └── test-data/      # staticData.ts & Faker factory.ts
├── tests/
│   └── e2e/
│       ├── 01-partner-journey.spec.ts
│       ├── 02-employer-journey.spec.ts
│       ├── 03-learner-journey.spec.ts
│       └── 04-overall-e2e.spec.ts
├── scripts/            # run-checklist.mjs & auth-role-interactive.mjs
├── Jenkinsfile
├── playwright.config.ts
└── tsconfig.json
```
