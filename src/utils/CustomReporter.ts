import fs from 'node:fs';
import path from 'node:path';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
  TestStep,
} from '@playwright/test/reporter';
import type { CustomTestRecord, RunStateData, StepRecord } from '@models/types';

interface CustomReporterOptions {
  outputDir?: string;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeSecrets(text: string): string {
  return text
    .replace(/\b\d{6}\b(?=\s*(?:OTP|TOTP|code))/gi, '******')
    .replace(/(MAILPIT_PASSWORD|TOTP_SECRET_[A-Z]+|CRYPTO_SECRET_KEY)=([^\s]+)/gi, '$1=****');
}

/**
 * Live Radio-Checklist Terminal Reporter + Standalone HTML/JSON QA Report.
 * - Prints real-time radio checkmarks for EVERY `test.step(...)`:
 *     (◎) running   (●) passed   (✖) failed   (–) skipped
 * - Embeds step tree, failure screenshots, requirement IDs, and RunState account/entity ledger.
 */
class CustomReporter implements Reporter {
  private readonly outputDir: string;
  private readonly records: CustomTestRecord[] = [];
  private readonly testStepsMap = new Map<string, StepRecord[]>();
  private readonly liveMode: boolean;
  private startedAt = '';
  private baseUrl = '';
  private totalTests = 0;
  private finishedTests = 0;

  constructor(options: CustomReporterOptions = {}) {
    this.outputDir = path.resolve(options.outputDir ?? 'reports');
    this.liveMode = (process.env.LIVE_CHECKLIST ?? 'true').toLowerCase() !== 'false';
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.startedAt = new Date().toISOString();
    this.baseUrl = config.projects[0]?.use?.baseURL ?? process.env.BASE_URL ?? '';
    this.totalTests = suite.allTests().length;
    fs.mkdirSync(path.join(this.outputDir, 'screenshots'), { recursive: true });

    if (this.liveMode) {
      const label = process.env.PW_SUITE_LABEL ?? 'SWAYAM Plus Test Run';
      console.log('');
      console.log(`${ANSI.bold}${ANSI.cyan}════════════════════════════════════════════════════════════════════${ANSI.reset}`);
      console.log(`${ANSI.bold}  SWAYAM Plus Live Checklist · ${label}${ANSI.reset}`);
      console.log(`${ANSI.dim}  Target: ${this.baseUrl}  |  Tests queued: ${this.totalTests}${ANSI.reset}`);
      console.log(`${ANSI.bold}${ANSI.cyan}════════════════════════════════════════════════════════════════════${ANSI.reset}`);
    }
  }

  onTestBegin(test: TestCase): void {
    this.testStepsMap.set(test.id, []);
    if (this.liveMode) {
      const idx = this.finishedTests + 1;
      console.log(`\n${ANSI.bold}(◎) [${idx}/${this.totalTests}] ${test.title}${ANSI.reset}`);
    }
  }

  onStepBegin(_test: TestCase, _result: TestResult, step: TestStep): void {
    if (step.category !== 'test.step') return;
    if (this.liveMode) {
      console.log(`    ${ANSI.yellow}(◎)${ANSI.reset} ${step.title} ...`);
    }
  }

  onStepEnd(test: TestCase, _result: TestResult, step: TestStep): void {
    if (step.category !== 'test.step') return;
    const status: StepRecord['status'] = step.error ? 'failed' : 'passed';
    const arr = this.testStepsMap.get(test.id) ?? [];
    arr.push({
      title: step.title,
      status,
      durationMs: step.duration,
      error: step.error?.message ? sanitizeSecrets(step.error.message.slice(0, 400)) : undefined,
    });
    this.testStepsMap.set(test.id, arr);

    if (this.liveMode) {
      const icon = status === 'passed' ? `${ANSI.green}(●)${ANSI.reset}` : `${ANSI.red}(✖)${ANSI.reset}`;
      const tag = status === 'passed' ? `${ANSI.green}DONE${ANSI.reset}` : `${ANSI.red}FAIL${ANSI.reset}`;
      console.log(`    ${icon} ${step.title}  ${ANSI.dim}[${tag} · ${(step.duration / 1000).toFixed(1)}s]${ANSI.reset}`);
    }
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.finishedTests += 1;
    const reqMatches = [
      ...new Set([
        ...[...test.title.matchAll(/\[((?:REQ|TC|OJT|CTC)-[A-Z0-9-]+(?:\s*,\s*(?:REQ|TC|OJT|CTC)-[A-Z0-9-]+)*)\]/g)]
          .flatMap((m) => m[1].split(',').map((s) => s.trim())),
        ...(this.testStepsMap.get(test.id) ?? []).flatMap((st) =>
          [...st.title.matchAll(/\[((?:REQ|TC|OJT|CTC)-[A-Z0-9-]+(?:\s*,\s*(?:REQ|TC|OJT|CTC)-[A-Z0-9-]+)*)\]/g)]
            .flatMap((m) => m[1].split(',').map((s) => s.trim()))
        ),
      ]),
    ];
    const savedScreenshots: string[] = [];

    for (const att of result.attachments) {
      if (att.contentType.startsWith('image/') && (att.path || att.body)) {
        const safeName = `${Date.now()}-${test.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 48)}.png`;
        const dest = path.join(this.outputDir, 'screenshots', safeName);
        if (att.path && fs.existsSync(att.path)) {
          fs.copyFileSync(att.path, dest);
          savedScreenshots.push(`screenshots/${safeName}`);
        } else if (att.body) {
          fs.writeFileSync(dest, att.body);
          savedScreenshots.push(`screenshots/${safeName}`);
        }
      }
    }

    const steps = this.testStepsMap.get(test.id) ?? [];

    if (this.liveMode) {
      const icon =
        result.status === 'passed'
          ? `${ANSI.green}(●)${ANSI.reset}`
          : result.status === 'skipped'
            ? `${ANSI.dim}(–)${ANSI.reset}`
            : `${ANSI.red}(✖)${ANSI.reset}`;
      console.log(
        `${icon} ${ANSI.bold}${result.status.toUpperCase()}${ANSI.reset} · ${(result.duration / 1000).toFixed(1)}s` +
        (savedScreenshots.length ? `  ${ANSI.yellow}Screenshot: reports/${savedScreenshots[0]}${ANSI.reset}` : '')
      );
    }

    this.records.push({
      id: test.id,
      title: test.title,
      fullTitle: test.titlePath().slice(1).join(' › '),
      project: test.parent.project()?.name ?? 'default',
      file: path.relative(process.cwd(), test.location.file).replace(/\\/g, '/'),
      status: result.status,
      durationMs: result.duration,
      retries: result.retry,
      error: result.error?.message ? sanitizeSecrets(result.error.message.slice(0, 1200)) : undefined,
      screenshots: savedScreenshots,
      requirementIds: reqMatches,
      steps,
    });
  }

  async onEnd(result: FullResult): Promise<void> {
    // Do not overwrite the latest run report when Playwright only lists tests (`--list`).
    if (this.records.length === 0) return;
    const { buildCtcCoverageCsv, buildCtcCoverageReport, buildCtcHtmlSection } = await import('./CtcReportBuilder');
    const ctcCoverage = buildCtcCoverageReport(this.records);
    const finishedAt = new Date().toISOString();
    const counts = {
      total: this.records.length,
      passed: this.records.filter((r) => r.status === 'passed').length,
      failed: this.records.filter((r) => r.status === 'failed' || r.status === 'timedOut').length,
      skipped: this.records.filter((r) => r.status === 'skipped').length,
    };

    const runStatePath = path.join(this.outputDir, 'run-state-latest.json');
    let runState: RunStateData | null = null;
    if (fs.existsSync(runStatePath)) {
      try {
        runState = JSON.parse(fs.readFileSync(runStatePath, 'utf8')) as RunStateData;
      } catch {
        runState = null;
      }
    }

    const stamp = finishedAt.replace(/[:.]/g, '-');
    const summaryPayload = {
      startedAt: this.startedAt,
      finishedAt,
      overallStatus: result.status,
      baseUrl: this.baseUrl,
      counts,
      ctcCoverage,
      runState,
      tests: this.records,
    };

    fs.mkdirSync(this.outputDir, { recursive: true });
    fs.writeFileSync(path.join(this.outputDir, `swayam-summary-${stamp}.json`), JSON.stringify(summaryPayload, null, 2));
    fs.writeFileSync(path.join(this.outputDir, 'swayam-summary-latest.json'), JSON.stringify(summaryPayload, null, 2));

    // Mandatory TC ID Coverage Exports for monthly Pravartak traceability reporting (Balaji Comment #7)
    fs.writeFileSync(
      path.join(this.outputDir, 'ctc-coverage-latest.json'),
      JSON.stringify(ctcCoverage, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(this.outputDir, 'ctc-coverage-latest.csv'),
      buildCtcCoverageCsv(ctcCoverage),
      'utf8'
    );

    const writeCustomHtml =
      (process.env.CUSTOM_HTML_REPORT ?? (process.env.CI === 'true' ? 'false' : 'true')).toLowerCase() !== 'false';
    if (writeCustomHtml) {
      const ranProjects = [...new Set(this.records.map((r) => r.project).filter(Boolean))];
      const suiteLabel = process.env.PW_SUITE_LABEL?.trim() || (ranProjects.join(', ') || undefined);
      const html = this.buildHtml({ ...summaryPayload, ctcHtml: buildCtcHtmlSection(ctcCoverage, suiteLabel) });
      fs.writeFileSync(path.join(this.outputDir, `swayam-summary-${stamp}.html`), html, 'utf8');
      fs.writeFileSync(path.join(this.outputDir, 'swayam-summary-latest.html'), html, 'utf8');
    }

    if (this.liveMode) {
      console.log(`\n${ANSI.bold}${ANSI.cyan}════════════════════════════════════════════════════════════════════${ANSI.reset}`);
      console.log(
        `  Summary: ${ANSI.green}${counts.passed} passed${ANSI.reset}  ·  ` +
        `${counts.failed ? ANSI.red : ANSI.dim}${counts.failed} failed${ANSI.reset}  ·  ` +
        `${ANSI.dim}${counts.skipped} skipped${ANSI.reset}  (Total: ${counts.total})`
      );
      console.log(
        `  CTC Scorecard (${ctcCoverage.totalCatalog}): ` +
        `${ANSI.green}${ctcCoverage.passed} passed${ANSI.reset}  ·  ` +
        `${ctcCoverage.failed ? ANSI.red : ANSI.dim}${ctcCoverage.failed} failed${ANSI.reset}  ·  ` +
        `${ANSI.yellow}${ctcCoverage.externalBlocked + ctcCoverage.manualOnly} ext/manual${ANSI.reset}  ·  ` +
        `${ANSI.dim}${ctcCoverage.notRun} not run${ANSI.reset}`
      );
      if (ctcCoverage.failed > 0) {
        const failedIds = ctcCoverage.items.filter((i) => i.liveStatus === 'failed').map((i) => i.id);
        console.log(`  ${ANSI.red}Failed CTC IDs:${ANSI.reset} ${failedIds.join(', ')}`);
      }
      console.log(`  TC Coverage CSV: ${ANSI.bold}${path.join(this.outputDir, 'ctc-coverage-latest.csv')}${ANSI.reset}`);
      if (writeCustomHtml) {
        console.log(`  HTML Report: ${ANSI.bold}${path.join(this.outputDir, 'swayam-summary-latest.html')}${ANSI.reset}`);
      }
      console.log(`${ANSI.bold}${ANSI.cyan}════════════════════════════════════════════════════════════════════${ANSI.reset}\n`);
    }
  }

  private buildHtml(data: {
    startedAt: string;
    finishedAt: string;
    overallStatus: string;
    baseUrl: string;
    counts: { total: number; passed: number; failed: number; skipped: number };
    runState: RunStateData | null;
    tests: CustomTestRecord[];
    ctcHtml?: string;
  }): string {
    const accountsHtml = data.runState?.accounts?.length
      ? `<section class="panel"><h2>Accounts Created / Reused in This Run (Click Copy for 2FA Recovery Codes)</h2>
         <table><thead><tr><th>Role</th><th>Mode</th><th>Email</th><th>Slug / Notes</th><th>2FA Recovery Codes</th><th>Timestamp</th></tr></thead><tbody>
         ${data.runState.accounts.map((a) => {
           const codes = a.recoveryCodes?.length ? a.recoveryCodes : [];
           const codesHtml = codes.length
             ? `<div class="rc-wrap"><code class="rc-list">${escapeHtml(codes.join(', '))}</code><button type="button" class="copy-btn" data-codes="${escapeHtml(codes.join('\n'))}" onclick="copyRecoveryCodes(this)">Copy codes</button></div>`
             : '<span class="muted">—</span>';
           return `<tr><td><strong>${escapeHtml(a.role.toUpperCase())}</strong></td><td><span class="pill pill-${a.mode === 'fresh' ? 'ok' : 'skip'}">${escapeHtml(a.mode)}</span></td><td class="mono">${escapeHtml(a.email)}</td><td>${escapeHtml(a.slug ?? a.notes ?? '—')}</td><td>${codesHtml}</td><td class="muted">${escapeHtml(a.createdAt)}</td></tr>`;
         }).join('')}
         </tbody></table></section>`
      : '';

    const entitiesHtml = data.runState?.entities?.length
      ? `<section class="panel"><h2>Courses, Proposals, Internships &amp; Redirects Verified</h2>
         <table><thead><tr><th>Type</th><th>Title</th><th>Slug / ID</th><th>Status</th><th>URL</th></tr></thead><tbody>
         ${data.runState.entities.map((e) => `<tr><td><strong>${escapeHtml(e.kind)}</strong></td><td>${escapeHtml(e.title)}</td><td class="mono">${escapeHtml(e.slugOrId ?? '—')}</td><td><span class="pill pill-ok">${escapeHtml(e.status ?? 'VERIFIED')}</span></td><td class="mono">${e.url ? `<a href="${escapeHtml(e.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.url)}</a>` : '—'}</td></tr>`).join('')}
         </tbody></table></section>`
      : '';

    const rows = data.tests
      .map((t) => {
        const badgeClass =
          t.status === 'passed' ? 'ok' : t.status === 'skipped' ? 'skip' : 'err';
        const radioIcon =
          t.status === 'passed' ? '●' : t.status === 'skipped' ? '–' : '✖';
        const stepsHtml = t.steps.length
          ? `<ul class="step-list">${t.steps.map((st) => {
              const cls = st.status === 'passed' ? 'ok' : 'err';
              const mark = st.status === 'passed' ? '●' : '✖';
              return `<li class="st-${cls}"><span class="radio-dot">${mark}</span> <span>${escapeHtml(st.title)}</span> <span class="st-time">(${(st.durationMs / 1000).toFixed(1)}s)</span>${st.error ? `<div class="st-err">${escapeHtml(st.error)}</div>` : ''}</li>`;
            }).join('')}</ul>`
          : '';
        const shotHtml = t.screenshots
          .map((src) => `<a href="${escapeHtml(src)}" target="_blank"><img class="thumb" src="${escapeHtml(src)}" alt="Test screenshot"></a>`)
          .join('');
        return `<tr class="row-${badgeClass}">
          <td><span class="pill pill-${badgeClass}">${radioIcon} ${escapeHtml(t.status.toUpperCase())}</span></td>
          <td><strong>${escapeHtml(t.project)}</strong></td>
          <td><div class="t-title">${escapeHtml(t.fullTitle)}</div><div class="meta">${escapeHtml(t.file)}${t.requirementIds.length ? ' · ' + escapeHtml(t.requirementIds.join(', ')) : ''}</div>${stepsHtml}${t.error ? `<pre class="errbox">${escapeHtml(t.error)}</pre>` : ''}</td>
          <td>${(t.durationMs / 1000).toFixed(1)}s</td>
          <td>${shotHtml || '<span class="muted">—</span>'}</td>
        </tr>`;
      })
      .join('\n');

    const suiteProjects = [...new Set(data.tests.map((t) => t.project).filter(Boolean))];
    const suiteBadge = process.env.PW_SUITE_LABEL?.trim() || (suiteProjects.join(', ') || 'SWAYAM Plus Test Run');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>SWAYAM Plus — ${escapeHtml(suiteBadge)} Report</title>
<style>
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #f4f6fa; color: #0f172a; }
  header { background: linear-gradient(135deg, #01295c, #147a0c); color: #fff; padding: 22px 28px; border-bottom: 5px solid #f48c06; }
  header h1 { margin: 0 0 6px; font-size: 22px; }
  .sub { font-size: 13px; opacity: 0.92; }
  .wrap { max-width: 1400px; margin: 20px auto 48px; padding: 0 20px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; }
  .card .v { font-size: 26px; font-weight: 800; color: #01295c; }
  .card.ok .v { color: #147a0c; } .card.err .v { color: #b42318; }
  .panel { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; margin-bottom: 18px; }
  .panel h2 { margin: 0 0 10px; font-size: 15px; color: #01295c; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; font-size: 13px; }
  th { background: #01295c; color: #fff; text-align: left; padding: 10px 12px; }
  td { padding: 10px 12px; border-top: 1px solid #e2e8f0; vertical-align: top; }
  .pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #fff; white-space: nowrap; }
  .pill-ok { background: #147a0c; } .pill-err { background: #b42318; } .pill-skip { background: #64748b; }
  .t-title { font-weight: 600; }
  .meta { font-size: 11.5px; color: #64748b; margin-top: 3px; }
  .step-list { list-style: none; margin: 8px 0 0; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
  .step-list li { padding: 3px 0; font-size: 12.4px; }
  .radio-dot { display: inline-block; width: 16px; font-weight: 900; }
  .st-ok .radio-dot { color: #147a0c; } .st-err .radio-dot { color: #b42318; }
  .st-time { color: #64748b; font-size: 11px; }
  .st-err { color: #7f1d1d; font-size: 11px; margin-left: 20px; }
  .errbox { background: #fef2f2; border: 1px solid #fecaca; color: #7f1d1d; padding: 8px; border-radius: 6px; font-size: 11.5px; white-space: pre-wrap; max-width: 680px; }
  .thumb { width: 190px; border: 1px solid #cbd5e1; border-radius: 6px; margin: 2px 4px 2px 0; }
  .mono { font-family: Consolas, monospace; font-size: 12px; }
  .muted { color: #94a3b8; }
  .rc-wrap { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; max-width: 340px; }
  .rc-list { font-family: Consolas, monospace; font-size: 11.5px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 8px; word-break: break-word; color: #0f172a; }
  .copy-btn { cursor: pointer; background: #01295c; color: #fff; border: none; border-radius: 6px; padding: 4px 10px; font-size: 11.5px; font-weight: 600; }
  .copy-btn:hover { background: #0b4182; }
  .copy-btn.copied { background: #147a0c; }
</style>
</head>
<body>
<header>
  <h1>SWAYAM Plus — ${escapeHtml(suiteBadge)} Report</h1>
  <div class="sub">Suite: <strong>${escapeHtml(suiteBadge)}</strong> · Environment: ${escapeHtml(data.baseUrl)} · Overall: <strong>${escapeHtml(data.overallStatus.toUpperCase())}</strong> · Started: ${escapeHtml(data.startedAt)} · Finished: ${escapeHtml(data.finishedAt)}</div>
</header>
<div class="wrap">
  <div class="cards">
    <div class="card"><div class="v">${data.counts.total}</div><div>Playwright Tests Run</div></div>
    <div class="card ok"><div class="v">${data.counts.passed}</div><div>Tests Passed (●)</div></div>
    <div class="card err"><div class="v">${data.counts.failed}</div><div>Tests Failed (✖)</div></div>
    <div class="card"><div class="v">${data.counts.skipped}</div><div>Tests Skipped (–)</div></div>
  </div>
  ${accountsHtml}
  ${entitiesHtml}
  ${data.ctcHtml ?? ''}
  <table>
    <thead><tr><th>Status</th><th>Project</th><th>Checklist Steps &amp; Traceability</th><th>Duration</th><th>Screenshots</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5" class="muted">No test results recorded.</td></tr>'}</tbody>
  </table>
</div>
<script>
function fallbackCopy(txt, done) {
  var ta = document.createElement('textarea');
  ta.value = txt;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    done();
  } finally {
    document.body.removeChild(ta);
  }
}
function copyRecoveryCodes(btn) {
  var txt = btn.getAttribute('data-codes') || '';
  var done = function() {
    var prev = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(function() { btn.textContent = prev; btn.classList.remove('copied'); }, 1800);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done).catch(function() { fallbackCopy(txt, done); });
  } else {
    fallbackCopy(txt, done);
  }
}
</script>
</body>
</html>`;
  }
}

export default CustomReporter;
