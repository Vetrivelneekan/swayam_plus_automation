import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Interactive Single-Browser Radio-Checklist Runner for SWAYAM Plus.
 * Eliminates flickering parallel headless browsers:
 * - Runs 1 sequential worker (no browser spam)
 * - Optional headed watch mode with slowMo (default 350ms)
 * - Streams live (◎) -> (●) / (✖) radio checkmarks per test.step
 * - Auto-opens reports/swayam-summary-latest.html when done
 *
 * Usage:
 *   npm run run:swayam
 *   npm run run:swayam -- --suite=smoke --headed --slowmo=350
 *   npm run run:swayam -- --suite=course --headed
 *   npm run run:swayam -- --suite=internship --headed
 *   npm run run:swayam -- --suite=master --headed
 *   npm run run:swayam -- --suite=api --headless
 */

const SUITES = {
  smoke: {
    label: 'Learner Smoke & Sanity (Fresh OTP -> Profile -> Search -> Free Enroll -> Partner Redirect)',
    args: ['playwright', 'test', '--project=smoke', '--workers=1', '--retries=0'],
  },
  course: {
    label: 'Full Partner -> Course -> PIC -> Admin -> Learner Live Catalog Cycle',
    args: ['playwright', 'test', 'tests/ui/e2e/course-approval-workflow.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
  },
  internship: {
    label: 'Full Employer -> Internship -> Admin -> Learner -> Shortlist/Offer Cycle',
    args: ['playwright', 'test', 'tests/ui/e2e/internship-hiring-workflow.spec.ts', '--project=e2e', '--workers=1', '--retries=0'],
  },
  master: {
    label: 'Master Suite (API + Learner Smoke + Course E2E + Internship E2E)',
    args: [
      'playwright', 'test',
      'tests/api/smoke/health.api.spec.ts',
      'tests/ui/learner/smoke.spec.ts',
      'tests/ui/e2e/course-approval-workflow.spec.ts',
      'tests/ui/e2e/internship-hiring-workflow.spec.ts',
      '--workers=1', '--retries=0',
    ],
  },
  static: {
    label: 'Static Accounts Auth Setup (Prompts for 2FA Authenticator OTPs)',
    args: ['playwright', 'test', '--project=setup', '--workers=1', '--retries=0'],
  },
  api: {
    label: 'API Health & Auth Boundary Suite',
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
      suiteKey = 'smoke';
    } else {
      const rl = readline.createInterface({ input, output });
      try {
        console.log('\n====================================================================');
        console.log('  SWAYAM Plus Preprod — Interactive Playwright Checklist Runner');
        console.log('====================================================================');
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

  // Reset per-run state ledger so this run records its own fresh & reused accounts/entities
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
  const pwArgs = SUITES[suiteKey].args.slice(1); // drop leading 'playwright'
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
