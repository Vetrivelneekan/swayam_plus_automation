import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Interactive Single-Browser Radio-Checklist Runner for SWAYAM Plus Preprod
 * Covers every section (01–11) of SWAYAM_Plus_Preprod_KT_Guide.pdf:
 * - Runs 1 sequential worker in 1 calm browser window (no flickering browser spam!)
 * - Supports headed watch mode (slowMo=350ms default) or headless
 * - Streams live (◎) -> (●) DONE / (✖) FAIL radio checkmarks per test.step
 * - Tracks all accounts & entities in RunState & auto-opens HTML report at end
 */

const SUITES = {
  smoke: {
    label: '01-02 · Learner Smoke & Sanity (Fresh OTP -> Validations -> Profile -> Search -> Free Enroll -> ICC CTA)',
    args: ['playwright', 'test', '--project=smoke', '--workers=1', '--retries=0'],
  },
  icc: {
    label: '11 · ICC Partner LMS + SWAYAM Plus SSO / Webhooks Verification (Unattended)',
    args: ['playwright', 'test', 'tests/ui/e2e/icc-sso-integration.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
  },
  course: {
    label: '03-05 · Partner -> PIC -> Admin -> Live Frontend Course Cycle (Static + 2FA)',
    args: ['playwright', 'test', 'tests/ui/e2e/course-approval-workflow.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
  },
  internship: {
    label: '06 · Employer -> Admin -> Learner -> Talent Search Cycle (Static + 2FA)',
    args: ['playwright', 'test', 'tests/ui/e2e/internship-hiring-workflow.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
  },
  freshCourse: {
    label: '03 · FRESH Partner EOI -> Admin Approve -> Mailpit DD Link Cycle (Creates Org!)',
    args: ['playwright', 'test', 'tests/ui/e2e/full-fresh-course-cycle.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
    extraEnv: { RUN_FRESH_ONBOARDING: 'true' },
  },
  freshInternship: {
    label: '06 · FRESH Employer 4-PDF EOI -> Mailpit Receipt Cycle (Creates Org!)',
    args: ['playwright', 'test', 'tests/ui/e2e/full-fresh-internship-cycle.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
    extraEnv: { RUN_FRESH_ONBOARDING: 'true' },
  },
  master: {
    label: 'Master Unattended Suite (API + Learner Smoke + ICC SSO + Public Route Audit)',
    args: [
      'playwright', 'test',
      '--project=smoke',
      '--project=e2e',
      '--project=analysis',
      'tests/api/smoke/health.api.spec.ts',
      'tests/ui/learner/smoke.spec.ts',
      'tests/ui/e2e/icc-sso-integration.spec.ts',
      'tests/analysis/route-audit.spec.ts',
      '--workers=1', '--retries=0',
    ],
  },
  static: {
    label: 'Static Accounts Auth Setup (Prompts for Authenticator 2FA OTPs)',
    args: ['playwright', 'test', '--project=setup', '--workers=1', '--retries=0'],
  },
  api: {
    label: '08 · API Health & Auth Boundary Suite',
    args: ['playwright', 'test', '--project=api', '--workers=1', '--retries=0'],
  },
};

function parseCliArgs() {
  const out = { suite: '', headless: null, slowMo: null, noOpen: false };
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--suite=')) out.suite = arg.slice(8).trim();
    else if (arg === '--headless') out.headless = true;
    else if (arg === '--headed') out.headless = false;
    else if (arg.startsWith('--slowmo=')) out.slowMo = Number(arg.slice(9));
    else if (arg === '--no-open') out.noOpen = true;
  }
  return out;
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
      suiteKey = 'master';
    } else {
      const rl = readline.createInterface({ input, output });
      try {
        console.log('\n============================================================================');
        console.log('  SWAYAM Plus Preprod — KT Guide Complete Checklist Runner (Playwright TS)');
        console.log('============================================================================');
        const keys = Object.keys(SUITES);
        keys.forEach((k, i) => {
          console.log(`  (${i + 1}) ${SUITES[k].label}`);
        });
        const pick = (await rl.question('\nChoose suite number [1]: ')).trim() || '1';
        suiteKey = keys[Number(pick) - 1] ?? 'smoke';

        if (headless === null) {
          console.log('\nBrowser display mode:');
          console.log('  (1) Headed — watch calmly in 1 browser window (slowMo = 350ms)');
          console.log('  (2) Headed — normal speed (slowMo = 0ms)');
          console.log('  (3) Headless — fast background run');
          const modePick = (await rl.question('Choose mode [1]: ')).trim() || '1';
          if (modePick === '3') {
            headless = true;
            slowMo = 0;
          } else if (modePick === '2') {
            headless = false;
            slowMo = 0;
          } else {
            headless = false;
            slowMo = 350;
          }
        }
      } finally {
        rl.close();
      }
    }
  }

  if (headless === null) headless = false;
  if (slowMo === null) slowMo = headless ? 0 : 350;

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
    ...(SUITES[suiteKey].extraEnv ?? {}),
    PW_RUN_ID: runId,
    PW_SUITE_LABEL: SUITES[suiteKey].label,
    LIVE_CHECKLIST: 'true',
    HEADLESS: String(headless),
    PW_SLOW_MO: String(slowMo),
    WORKERS: '1',
    RETRIES: '0',
    INTERACTIVE_2FA: process.env.INTERACTIVE_2FA ?? 'true',
  };

  console.log(`\nStarting: ${SUITES[suiteKey].label}`);
  console.log(`Mode: ${headless ? 'Headless' : `Headed (slowMo=${slowMo}ms)`} | Workers: 1 | Retries: 0\n`);

  const pwCli = path.resolve(process.cwd(), 'node_modules', '@playwright', 'test', 'cli.js');
  const pwArgs = SUITES[suiteKey].args.slice(1);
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
