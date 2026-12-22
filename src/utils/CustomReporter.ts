import fs from 'node:fs';
import path from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import type { CustomTestRecord } from '@models/types';

interface CustomReporterOptions {
  outputDir?: string;
}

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

class CustomReporter implements Reporter {
  private readonly outputDir: string;
  private readonly records: CustomTestRecord[] = [];
  private startedAt = '';
  private baseUrl = '';

  constructor(options: CustomReporterOptions = {}) {
    this.outputDir = path.resolve(options.outputDir ?? 'reports');
  }

  onBegin(config: FullConfig, _suite: Suite): void {
    this.startedAt = new Date().toISOString();
    this.baseUrl = config.projects[0]?.use?.baseURL ?? process.env.BASE_URL ?? '';
    fs.mkdirSync(path.join(this.outputDir, 'screenshots'), { recursive: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const reqMatches = [...test.title.matchAll(/\[(REQ-[A-Z0-9-]+|TC-[A-Z0-9-]+)\]/g)].map((m) => m[1]);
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
    });
  }

  onEnd(result: FullResult): void {
    const finishedAt = new Date().toISOString();
    const counts = {
      total: this.records.length,
      passed: this.records.filter((r) => r.status === 'passed').length,
      failed: this.records.filter((r) => r.status === 'failed' || r.status === 'timedOut').length,
      skipped: this.records.filter((r) => r.status === 'skipped').length,
    };

    const stamp = finishedAt.replace(/[:.]/g, '-');
    const summaryPayload = {
      startedAt: this.startedAt,
      finishedAt,
      overallStatus: result.status,
      baseUrl: this.baseUrl,
      counts,
      tests: this.records,
    };

    fs.mkdirSync(this.outputDir, { recursive: true });
    fs.writeFileSync(path.join(this.outputDir, `swayam-summary-${stamp}.json`), JSON.stringify(summaryPayload, null, 2));
    fs.writeFileSync(path.join(this.outputDir, 'swayam-summary-latest.json'), JSON.stringify(summaryPayload, null, 2));

    const html = this.buildHtml(summaryPayload);
    fs.writeFileSync(path.join(this.outputDir, `swayam-summary-${stamp}.html`), html, 'utf8');
    fs.writeFileSync(path.join(this.outputDir, 'swayam-summary-latest.html'), html, 'utf8');
  }

  private buildHtml(data: {
    startedAt: string;
    finishedAt: string;
    overallStatus: string;
    baseUrl: string;
    counts: { total: number; passed: number; failed: number; skipped: number };
    tests: CustomTestRecord[];
  }): string {
    const rows = data.tests
      .map((t) => {
        const badgeClass =
          t.status === 'passed' ? 'ok' : t.status === 'skipped' ? 'skip' : 'err';
        const shotHtml = t.screenshots
          .map((src) => `<a href="${escapeHtml(src)}" target="_blank"><img class="thumb" src="${escapeHtml(src)}" alt="Failure screenshot"></a>`)
          .join('');
        return `<tr class="row-${badgeClass}">
          <td><span class="pill pill-${badgeClass}">${escapeHtml(t.status.toUpperCase())}</span></td>
          <td><strong>${escapeHtml(t.project)}</strong></td>
          <td><div>${escapeHtml(t.fullTitle)}</div><div class="meta">${escapeHtml(t.file)}${t.requirementIds.length ? ' · ' + escapeHtml(t.requirementIds.join(', ')) : ''}</div>${t.error ? `<pre class="errbox">${escapeHtml(t.error)}</pre>` : ''}</td>
          <td>${(t.durationMs / 1000).toFixed(1)}s</td>
          <td>${shotHtml || '<span class="muted">—</span>'}</td>
        </tr>`;
      })
      .join('\n');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>SWAYAM Plus Playwright QA Report</title>
<style>
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #f4f6fa; color: #0f172a; }
  header { background: linear-gradient(135deg, #01295c, #147a0c); color: #fff; padding: 20px 28px; border-bottom: 4px solid #f48c06; }
  header h1 { margin: 0 0 6px; font-size: 22px; }
  .sub { font-size: 13px; opacity: 0.9; }
  .wrap { max-width: 1380px; margin: 20px auto; padding: 0 20px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; }
  .card .v { font-size: 26px; font-weight: 800; color: #01295c; }
  .card.ok .v { color: #147a0c; } .card.err .v { color: #b42318; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; font-size: 13px; }
  th { background: #01295c; color: #fff; text-align: left; padding: 10px 12px; }
  td { padding: 10px 12px; border-top: 1px solid #e2e8f0; vertical-align: top; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #fff; }
  .pill-ok { background: #147a0c; } .pill-err { background: #b42318; } .pill-skip { background: #64748b; }
  .meta { font-size: 11.5px; color: #64748b; margin-top: 3px; }
  .errbox { background: #fef2f2; border: 1px solid #fecaca; color: #7f1d1d; padding: 8px; border-radius: 6px; font-size: 11.5px; white-space: pre-wrap; max-width: 680px; }
  .thumb { width: 180px; border: 1px solid #cbd5e1; border-radius: 6px; margin: 2px 4px 2px 0; }
  .muted { color: #94a3b8; }
</style>
</head>
<body>
<header>
  <h1>SWAYAM Plus — Playwright Automation Summary Report</h1>
  <div class="sub">Environment: ${escapeHtml(data.baseUrl)} · Status: <strong>${escapeHtml(data.overallStatus.toUpperCase())}</strong> · Started: ${escapeHtml(data.startedAt)} · Finished: ${escapeHtml(data.finishedAt)}</div>
</header>
<div class="wrap">
  <div class="cards">
    <div class="card"><div class="v">${data.counts.total}</div><div>Total Tests</div></div>
    <div class="card ok"><div class="v">${data.counts.passed}</div><div>Passed</div></div>
    <div class="card err"><div class="v">${data.counts.failed}</div><div>Failed / Timed Out</div></div>
    <div class="card"><div class="v">${data.counts.skipped}</div><div>Skipped</div></div>
  </div>
  <table>
    <thead><tr><th>Status</th><th>Project</th><th>Test &amp; Traceability</th><th>Duration</th><th>Screenshots</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5" class="muted">No test results recorded.</td></tr>'}</tbody>
  </table>
</div>
</body>
</html>`;
  }
}

export default CustomReporter;
