import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Unified 4-Endpoint Checklist Runner for SWAYAM Plus Preprod:
 * - e2e      : Overall E2E (API + Partner -> Course -> Employer -> Internship -> Unified Learner -> Shortlist/Offer + ICC SSO)
 * - partner  : Exclusive Partner Journey (Partner Create -> DD -> MOU -> Course -> PIC -> Admin Publish -> Learner Enroll -> Continue Learning)
 * - employer : Exclusive Employer Journey (Employer Create -> Onboard -> Listing -> Admin Publish -> Learner Apply -> Shortlist -> Reveal -> Offer)
 * - learner  : Exclusive Learner Journey (Auth/Profile -> Partner Course Enroll till Continue Learning -> Turn On Internships & Apply)
 */

const SUITES = {
  e2e: {
    label: 'OVERALL E2E · API + Partner/Course + Employer/Internship + Unified Learner -> Continue Learning & Shortlist/Offer',
    project: 'e2e',
    requiresAdmin: true,
  },
  partner: {
    label: 'PARTNER JOURNEY · Become Partner -> Course Proposal -> PIC -> Admin Publish -> Learner Enroll -> Continue Learning',
    project: 'partner',
    requiresAdmin: true,
  },
  employer: {
    label: 'EMPLOYER JOURNEY · Become Employer -> Listing -> Admin Publish -> Learner Apply -> Shortlist -> Offer',
    project: 'employer',
    requiresAdmin: true,
  },
  learner: {
    label: 'LEARNER JOURNEY · Auth & Onboarding -> Course Enroll (Continue Learning) -> Turn On Internships & Apply',
    project: 'learner',
    requiresAdmin: false,
  },
  full: {
    label: 'FULL PLATFORM COVERAGE · Public/Auth/RBAC + Partner/PIC Full + Employer Full + Learner Full + Negatives',
    project: 'full',
    requiresAdmin: false,
  },
  rbac: {
    label: 'PUBLIC, AUTH NEGATIVES & CROSS-ROLE RBAC MATRIX',
    project: 'rbac',
    requiresAdmin: false,
  },
  'partner-full': {
    label: 'PARTNER & PIC FULL MODULES, SUB-TABS & NEGATIVE MATRIX',
    project: 'partner-full',
    requiresAdmin: false,
  },
  'employer-full': {
    label: 'EMPLOYER FULL MODULES, TALENT SEARCH, ORG LOCK & NEGATIVE MATRIX',
    project: 'employer-full',
    requiresAdmin: false,
  },
  'learner-full': {
    label: 'LEARNER FULL DASHBOARD, PROFILE, CATALOG & INTERNSHIP NEGATIVES',
    project: 'learner-full',
    requiresAdmin: false,
  },
  'admin-full': {
    label: 'ADMIN FULL CONSOLE · All 9 Routes & Governance Sub-Tabs',
    project: 'admin-full',
    requiresAdmin: true,
  },
  'preprod-full': {
    label: 'PREPROD FULL GAP, NEGATIVE, NODAL (/agency) & 6-ROLE RBAC SUITE',
    project: 'preprod-full',
    requiresAdmin: true,
  },
  smoke: {
    label: 'SMOKE SUITE · 3-Pillar + Nodal + PIC + RBAC Core Gates',
    project: 'smoke',
    requiresAdmin: false,
  },
  sanity: {
    label: 'SANITY & NEGATIVE SECURITY MATRIX · Auth/OTP/2FA/Forms/Opt-Out',
    project: 'sanity',
    requiresAdmin: false,
  },
  regression: {
    label: 'PARAMETERIZED REGRESSION MATRIX · Filters, Picklists, DPDP & RBAC',
    project: 'regression',
    requiresAdmin: false,
  },
  'admin-regression': {
    label: 'ADMIN GOVERNANCE REGRESSION SUITE',
    project: 'admin-regression',
    requiresAdmin: true,
  },
  'partner-regression': {
    label: 'EXPANDED PARTNER + PIC + NODAL PILLAR REGRESSION SUITE',
    project: 'partner-regression',
    requiresAdmin: false,
  },
  'employer-regression': {
    label: 'EXPANDED EMPLOYER PILLAR REGRESSION SUITE',
    project: 'employer-regression',
    requiresAdmin: false,
  },
  'learner-regression': {
    label: 'EXPANDED LEARNER + CATALOG + PUBLIC PILLAR REGRESSION SUITE',
    project: 'learner-regression',
    requiresAdmin: false,
  },
  'pillar-regression': {
    label: 'ALL 3-PILLAR EXPANDED REGRESSION SUITES (Partner/PIC/Nodal + Employer + Learner)',
    project: 'pillar-regression',
    requiresAdmin: false,
  },
  ctc: {
    label: 'UNIFIED 305-TC CONSOLIDATED MASTER SUITE (3 Pillars + All 12 CTC Modules)',
    project: 'ctc',
    requiresAdmin: true,
  },
  'ctc-smoke': {
    label: 'CONSOLIDATED CTC SMOKE SUITE (@smoke P1 Core Journeys + Critical Gates)',
    project: 'ctc-smoke',
    requiresAdmin: true,
  },
  'ctc-sanity': {
    label: 'CONSOLIDATED CTC SANITY SUITE (@sanity Negatives, RBAC, Boundaries & Rules)',
    project: 'ctc-sanity',
    requiresAdmin: true,
  },
  'ctc-regression': {
    label: 'CONSOLIDATED CTC REGRESSION SUITE (@regression Deep Portal, NFR & Perf)',
    project: 'ctc-regression',
    requiresAdmin: true,
  },
};

function parseCliArgs() {
  const out = {
    suite: '',
    headless: null,
    slowMo: null,
    noOpen: false,
    newPartner: true,
    newEmployer: true,
    newLearner: true,
  };
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--suite=')) out.suite = arg.slice(8).trim();
    else if (arg === '--headless') out.headless = true;
    else if (arg === '--headed') out.headless = false;
    else if (arg.startsWith('--slowmo=')) out.slowMo = Number(arg.slice(9));
    else if (arg === '--no-open') out.noOpen = true;
    else if (arg === '--new-partner') out.newPartner = true;
    else if (arg === '--reuse-partner') out.newPartner = false;
    else if (arg === '--new-employer') out.newEmployer = true;
    else if (arg === '--reuse-employer') out.newEmployer = false;
    else if (arg === '--new-learner') out.newLearner = true;
    else if (arg === '--reuse-learner') out.newLearner = false;
    else if (arg === '--reuse') {
      out.newPartner = false;
      out.newEmployer = false;
      out.newLearner = false;
    }
  }
  return out;
}

async function isAdminAuthValid(baseUrl) {
  const adminAuth = path.resolve(process.cwd(), 'playwright', '.auth', 'admin.json');
  if (!fs.existsSync(adminAuth)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(adminAuth, 'utf8'));
    const session = (parsed.cookies ?? []).find((c) => c.name === 'sp_session');
    if (!session) return false;
    if (session.expires && session.expires * 1000 <= Date.now() + 60_000) return false;
    const cookieHeader = (parsed.cookies ?? []).map((c) => `${c.name}=${c.value}`).join('; ');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8_000);
    try {
      const res = await fetch(`${baseUrl}/admin`, {
        headers: { Cookie: cookieHeader },
        redirect: 'manual',
        signal: ctrl.signal,
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location') ?? '';
        if (/\/login/i.test(loc) || /stale=1/i.test(loc)) return false;
      }
      return res.status < 400;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

function openHtmlReport(filePath) {
  if (!fs.existsSync(filePath)) return;
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', filePath], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [filePath], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function main() {
  const cli = parseCliArgs();
  let suiteKey = cli.suite;
  let headless = cli.headless;
  let slowMo = cli.slowMo;

  if (!suiteKey || !SUITES[suiteKey]) {
    if (!input.isTTY) {
      suiteKey = 'e2e';
    } else {
      const rl = readline.createInterface({ input, output });
      try {
        console.log('\n============================================================================');
        console.log('  SWAYAM Plus Preprod — 4-Endpoint Automation Runner');
        console.log('============================================================================');
        const keys = Object.keys(SUITES);
        keys.forEach((k, i) => {
          console.log(`  (${i + 1}) ${SUITES[k].label}`);
        });
        const pick = (await rl.question('\nChoose suite number [1]: ')).trim() || '1';
        suiteKey = keys[Number(pick) - 1] ?? 'e2e';
      } finally {
        rl.close();
      }
    }
  }

  if (headless === null) headless = false;
  if (slowMo === null) slowMo = headless ? 0 : 250;

  const baseUrl = (process.env.BASE_URL ?? 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');
  // Fail fast with helpful instruction before creating fresh Partner/Employer if Admin session expired
  if (SUITES[suiteKey].requiresAdmin && !(await isAdminAuthValid(baseUrl))) {
    console.error('\n[AUTH REQUIRED] Admin session (playwright/.auth/admin.json) is missing or expired (server rejected stale cookie).');
    console.error('Run `npm run auth:admin` first (email OTP via Mailpit is automatic; enter 6-digit Authenticator code).\n');
    process.exit(1);
  }

  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  const runId = `run-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14)}`;
  fs.writeFileSync(
    path.join(reportsDir, 'run-state-latest.json'),
    JSON.stringify({ runId, startedAt: new Date().toISOString(), suite: SUITES[suiteKey].label, accounts: [], entities: [] }, null, 2),
    'utf8'
  );

  const env = {
    ...process.env,
    CREATE_NEW_PARTNER: String(cli.newPartner),
    CREATE_NEW_EMPLOYER: String(cli.newEmployer),
    CREATE_NEW_LEARNER: String(cli.newLearner),
    PW_RUN_ID: runId,
    PW_SUITE_LABEL: SUITES[suiteKey].label,
    LIVE_CHECKLIST: 'true',
    HEADLESS: String(headless),
    PW_SLOW_MO: String(slowMo),
    WORKERS: '1',
    RETRIES: '0',
    DEFAULT_TIMEOUT_MS: '300000',
    INTERACTIVE_2FA: process.env.INTERACTIVE_2FA ?? 'true',
  };

  console.log(`\nStarting: ${SUITES[suiteKey].label}`);
  console.log(
    `Mode: ${headless ? 'Headless' : `Headed (slowMo=${slowMo}ms)`} | Fresh(Ptr=${cli.newPartner}, Emp=${cli.newEmployer}, Lrn=${cli.newLearner})\n`
  );

  const pwCli = path.resolve(process.cwd(), 'node_modules', '@playwright', 'test', 'cli.js');
  const pwArgs = ['test', `--project=${SUITES[suiteKey].project}`, '--workers=1', '--retries=0'];
  const grepFlag = process.argv.find((a) => a.startsWith('--grep='));
  if (grepFlag) pwArgs.push(grepFlag);
  const child = spawn(process.execPath, [pwCli, ...pwArgs], {
    env,
    stdio: 'inherit',
  });

  const code = await new Promise((resolve) => child.on('close', resolve));
  const reportHtml = path.join(reportsDir, 'swayam-summary-latest.html');

  if (!cli.noOpen && fs.existsSync(reportHtml)) {
    console.log(`\nOpening HTML report: ${reportHtml}`);
    openHtmlReport(reportHtml);
  }
  process.exit(code ?? 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
