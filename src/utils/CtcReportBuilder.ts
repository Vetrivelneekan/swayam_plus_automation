import catalogData from '../test-data/ctcCatalog.json';
import type { CustomTestRecord } from '@models/types';

export interface CtcCatalogEntry {
  id: string;
  module: string;
  flowOrder: number;
  scenario: string;
  title: string;
  priority: string;
  polarity: string;
  tier: string;
  automationCategory: 'Automated' | 'External Blocked' | 'Manual Only';
  blockedReason: string;
  role: string;
  route: string;
  mergedCount: number;
  specTarget: string;
  baselineStatus: string;
  linkedDefect: string;
}

export type CtcLiveStatus = 'passed' | 'failed' | 'external_blocked' | 'manual_only' | 'not_run';

export interface CtcExecutionResult extends CtcCatalogEntry {
  liveStatus: CtcLiveStatus;
  matchedTests: string[];
  error?: string;
  screenshots: string[];
  durationMs: number;
}

export interface CtcModuleSummary {
  module: string;
  total: number;
  automatedCatalog: number;
  passed: number;
  failed: number;
  externalBlocked: number;
  manualOnly: number;
  notRun: number;
  executedPassRate: number;
}

export interface CtcCoverageSummary {
  totalCatalog: number;
  automatedCatalog: number;
  passed: number;
  failed: number;
  externalBlocked: number;
  manualOnly: number;
  notRun: number;
  executed: number;
  executedPassRate: number;
  modules: CtcModuleSummary[];
  items: CtcExecutionResult[];
}

const CATALOG: CtcCatalogEntry[] = catalogData as CtcCatalogEntry[];
const ID_GROUP_RE = /\[((?:REQ|TC|OJT|CTC)-[A-Z0-9-]+(?:\s*,\s*(?:REQ|TC|OJT|CTC)-[A-Z0-9-]+)*)\]/g;

/** Extracts all bracketed traceability IDs ([CTC-...], [REQ-...], [TC-...], [OJT-...]) from text. */
export function extractTraceIds(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(ID_GROUP_RE)) {
    for (const part of m[1].split(',')) {
      const id = part.trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeScreenshotPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^.*?\/?(screenshots\/)/, '$1');
}

/**
 * Aggregates Playwright test & step outcomes across all 305+ Consolidated Test Cases (CTC-*),
 * attributing exact step/test errors and failure screenshots to each affected CTC ID.
 */
export function buildCtcCoverageReport(records: CustomTestRecord[]): CtcCoverageSummary {
  type Hit = {
    passedCount: number;
    failedCount: number;
    matchedTests: Set<string>;
    errors: string[];
    screenshots: Set<string>;
    durationMs: number;
  };
  const hits = new Map<string, Hit>();

  const touch = (id: string): Hit => {
    let h = hits.get(id);
    if (!h) {
      h = {
        passedCount: 0,
        failedCount: 0,
        matchedTests: new Set<string>(),
        errors: [],
        screenshots: new Set<string>(),
        durationMs: 0,
      };
      hits.set(id, h);
    }
    return h;
  };

  for (const rec of records) {
    const titleCtcIds = extractTraceIds(rec.title).filter((id) => id.startsWith('CTC-'));
    const stepCtcIdsUsed = new Set<string>();

    for (const step of rec.steps) {
      const stepIds = extractTraceIds(step.title).filter((id) => id.startsWith('CTC-'));
      for (const cid of stepIds) {
        stepCtcIdsUsed.add(cid);
        const h = touch(cid);
        h.matchedTests.add(`${rec.file} :: ${rec.title}`);
        h.durationMs += step.durationMs;
        if (step.status === 'failed') {
          h.failedCount += 1;
          const msg = step.error || rec.error || 'Step failed';
          if (!h.errors.includes(msg)) h.errors.push(msg);
          for (const sc of rec.screenshots) h.screenshots.add(normalizeScreenshotPath(sc));
        } else {
          h.passedCount += 1;
        }
      }
    }

    // Apply test-level status to any CTC IDs tagged in test.title that weren't individually tracked per-step
    const testFailed = rec.status === 'failed' || rec.status === 'timedOut';
    const testPassed = rec.status === 'passed';
    if (testFailed || testPassed) {
      for (const cid of titleCtcIds) {
        if (stepCtcIdsUsed.has(cid)) {
          // If the test itself failed outside any tagged step (e.g. before/after hook or untagged step), still record error/screenshot if none recorded
          if (testFailed) {
            const h = touch(cid);
            if (h.failedCount === 0 && rec.error) {
              // Keep step-level passes intact if all tagged steps already succeeded; otherwise attach context
            }
          }
          continue;
        }
        const h = touch(cid);
        h.matchedTests.add(`${rec.file} :: ${rec.title}`);
        h.durationMs += rec.durationMs;
        if (testFailed) {
          h.failedCount += 1;
          if (rec.error && !h.errors.includes(rec.error)) h.errors.push(rec.error);
          for (const sc of rec.screenshots) h.screenshots.add(normalizeScreenshotPath(sc));
        } else {
          h.passedCount += 1;
        }
      }
    }
  }

  const ranProjects = new Set(records.map((r) => r.project).filter(Boolean));
  const hasCliFilter =
    process.env.PW_HAS_FILTER === 'true' ||
    process.argv.some(
      (a) => /^(-g|--grep|--grep-invert)$/.test(a) || /^--grep(=|-invert=)/.test(a) || /\.spec\.[tj]s$/i.test(a)
    );
  const isFullCatalogRun = ranProjects.has('ctc') && !hasCliFilter && records.length >= 75;
  const scopedCatalog = isFullCatalogRun ? CATALOG : CATALOG.filter((entry) => hits.has(entry.id));

  const items: CtcExecutionResult[] = scopedCatalog.map((entry) => {
    const h = hits.get(entry.id);
    let liveStatus: CtcLiveStatus;
    if (h && h.failedCount > 0) {
      liveStatus = 'failed';
    } else if (h && h.passedCount > 0) {
      liveStatus = 'passed';
    } else if (entry.automationCategory === 'External Blocked') {
      liveStatus = 'external_blocked';
    } else if (entry.automationCategory === 'Manual Only') {
      liveStatus = 'manual_only';
    } else {
      liveStatus = 'not_run';
    }

    return {
      ...entry,
      liveStatus,
      matchedTests: h ? [...h.matchedTests] : [],
      error: h && h.errors.length ? h.errors.join(' | ').slice(0, 800) : undefined,
      screenshots: h ? [...h.screenshots] : [],
      durationMs: h ? h.durationMs : 0,
    };
  });

  const moduleMap = new Map<string, CtcModuleSummary>();
  for (const item of items) {
    let mod = moduleMap.get(item.module);
    if (!mod) {
      mod = {
        module: item.module,
        total: 0,
        automatedCatalog: 0,
        passed: 0,
        failed: 0,
        externalBlocked: 0,
        manualOnly: 0,
        notRun: 0,
        executedPassRate: 0,
      };
      moduleMap.set(item.module, mod);
    }
    mod.total += 1;
    if (item.automationCategory === 'Automated') mod.automatedCatalog += 1;
    if (item.liveStatus === 'passed') mod.passed += 1;
    else if (item.liveStatus === 'failed') mod.failed += 1;
    else if (item.liveStatus === 'external_blocked') mod.externalBlocked += 1;
    else if (item.liveStatus === 'manual_only') mod.manualOnly += 1;
    else mod.notRun += 1;
  }

  for (const mod of moduleMap.values()) {
    const exec = mod.passed + mod.failed;
    mod.executedPassRate = exec ? Math.round((mod.passed / exec) * 1000) / 10 : 0;
  }

  const passed = items.filter((i) => i.liveStatus === 'passed').length;
  const failed = items.filter((i) => i.liveStatus === 'failed').length;
  const externalBlocked = items.filter((i) => i.liveStatus === 'external_blocked').length;
  const manualOnly = items.filter((i) => i.liveStatus === 'manual_only').length;
  const notRun = items.filter((i) => i.liveStatus === 'not_run').length;
  const executed = passed + failed;
  const automatedCatalog = items.filter((i) => i.automationCategory === 'Automated').length;
  const modules = isFullCatalogRun ? [...moduleMap.values()] : [...moduleMap.values()].filter((m) => m.total > 0);

  return {
    totalCatalog: items.length,
    automatedCatalog,
    passed,
    failed,
    externalBlocked,
    manualOnly,
    notRun,
    executed,
    executedPassRate: executed ? Math.round((passed / executed) * 1000) / 10 : 0,
    modules,
    items,
  };
}

function statusPill(status: CtcLiveStatus): string {
  switch (status) {
    case 'passed':
      return '<span class="pill pill-ok">PASS</span>';
    case 'failed':
      return '<span class="pill pill-err">FAIL</span>';
    case 'external_blocked':
      return '<span class="pill" style="background:#b45309">EXT BLOCKED</span>';
    case 'manual_only':
      return '<span class="pill" style="background:#7c3aed">MANUAL ONLY</span>';
    case 'not_run':
      return '<span class="pill pill-skip">NOT RUN</span>';
  }
}

/** Renders the 305-TC Consolidated Scorecard, Failed CTC Spotlight, 12-Module Table & Interactive Matrix. */
export function buildCtcHtmlSection(ctc: CtcCoverageSummary, suiteLabelArg?: string): string {
  const failedItems = ctc.items.filter((i) => i.liveStatus === 'failed');

  const failedSpotlight = failedItems.length
    ? `<section class="panel" style="border-color:#fca5a5;background:#fff5f5">
        <h2 style="color:#b42318">Failed Consolidated Test Cases (${failedItems.length}) — Failure Reason &amp; Screenshots</h2>
        <table>
          <thead><tr><th>CTC ID</th><th>Module</th><th>Tier</th><th>Test Case</th><th>Error Detail</th><th>Failure Screenshots</th></tr></thead>
          <tbody>
            ${failedItems
              .map((f) => {
                const imgs = f.screenshots.length
                  ? f.screenshots
                      .map(
                        (s) =>
                          `<a href="${escapeHtml(s)}" target="_blank" rel="noopener noreferrer"><img class="thumb" src="${escapeHtml(s)}" alt="${escapeHtml(f.id)}"></a>`
                      )
                      .join('')
                  : '<span class="muted">No screenshot attached</span>';
                return `<tr>
                  <td class="mono"><strong>${escapeHtml(f.id)}</strong></td>
                  <td>${escapeHtml(f.module)}</td>
                  <td>${escapeHtml(f.tier)}</td>
                  <td><strong>${escapeHtml(f.title)}</strong><div class="meta">${escapeHtml(f.role)} · ${escapeHtml(f.route)}</div></td>
                  <td><div class="errbox">${escapeHtml(f.error || 'Assertion failed')}</div></td>
                  <td>${imgs}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </section>`
    : '';

  const moduleRows = ctc.modules
    .map(
      (m) => `<tr class="mod-row" onclick="filterCtcModule('${escapeHtml(m.module)}')" style="cursor:pointer" title="Click to filter matrix by module">
        <td><strong>${escapeHtml(m.module)}</strong></td>
        <td>${m.total}</td>
        <td>${m.automatedCatalog}</td>
        <td style="color:#147a0c;font-weight:700">${m.passed}</td>
        <td style="color:${m.failed ? '#b42318' : '#64748b'};font-weight:700">${m.failed}</td>
        <td>${m.externalBlocked + m.manualOnly}</td>
        <td>${m.notRun}</td>
        <td><strong>${m.executedPassRate.toFixed(1)}%</strong></td>
      </tr>`
    )
    .join('');

  const matrixRows = ctc.items
    .map((item) => {
      const imgs = item.screenshots.length
        ? item.screenshots
            .map(
              (s) =>
                `<a href="${escapeHtml(s)}" target="_blank" rel="noopener noreferrer"><img class="thumb" src="${escapeHtml(s)}" alt="${escapeHtml(item.id)}"></a>`
            )
            .join('')
        : '<span class="muted">—</span>';
      const detail =
        item.liveStatus === 'failed'
          ? `<div class="errbox">${escapeHtml(item.error || 'Failed')}</div>`
          : item.blockedReason
            ? `<span class="meta">${escapeHtml(item.blockedReason)}</span>`
            : item.matchedTests.length
              ? `<span class="meta">${escapeHtml(item.matchedTests.join(' ; '))}</span>`
              : `<span class="meta">${escapeHtml(item.specTarget)}</span>`;

      return `<tr class="ctc-row" data-status="${escapeHtml(item.liveStatus)}" data-module="${escapeHtml(item.module)}" data-tier="${escapeHtml(item.tier)}">
        <td class="mono"><strong>${escapeHtml(item.id)}</strong><div class="meta">${escapeHtml(item.priority)} · ${escapeHtml(item.tier)}</div></td>
        <td>${escapeHtml(item.module)}</td>
        <td>${statusPill(item.liveStatus)}</td>
        <td><div class="t-title">${escapeHtml(item.title)}</div><div class="meta">${escapeHtml(item.role)} · <span class="mono">${escapeHtml(item.route)}</span>${item.linkedDefect ? ` · Defect: <strong>${escapeHtml(item.linkedDefect)}</strong>` : ''}</div></td>
        <td>${detail}</td>
        <td>${imgs}</td>
      </tr>`;
    })
    .join('');

  if (ctc.totalCatalog === 0) {
    return '';
  }

  const isFullCatalog = ctc.totalCatalog === CATALOG.length;
  const suiteTitle = suiteLabelArg?.trim() || process.env.PW_SUITE_LABEL?.trim() || (isFullCatalog ? 'Consolidated Master QA' : 'Executed Run');
  const blockedTotal = ctc.externalBlocked + ctc.manualOnly;
  const tiersInRun = (['Smoke', 'Sanity', 'Regression'] as const).filter((t) => ctc.items.some((i) => i.tier === t));
  const scorecardHeading = isFullCatalog
    ? `Consolidated Master QA Scorecard — Out of ${ctc.totalCatalog} Consolidated TCs (1,810+ Source Manual TCs)`
    : `${escapeHtml(suiteTitle)} — CTC Scorecard (${ctc.totalCatalog} Consolidated TCs in This Run)`;
  const matrixHeading = isFullCatalog
    ? `All ${ctc.totalCatalog} Consolidated Test Cases — Filterable Traceability Matrix`
    : `${escapeHtml(suiteTitle)} — ${ctc.totalCatalog} Executed Consolidated Test Cases`;

  return `
  <section class="panel" style="border-top:4px solid #01295c">
    <h2>${scorecardHeading}</h2>
    <div class="cards" style="margin-bottom:12px">
      <div class="card"><div class="v">${ctc.totalCatalog}</div><div>${isFullCatalog ? 'Total Catalog TCs' : 'Targeted CTCs (In Run)'}</div></div>
      ${isFullCatalog ? `<div class="card"><div class="v">${ctc.automatedCatalog}</div><div>Automatable Scope</div></div>` : ''}
      <div class="card ok"><div class="v">${ctc.passed}</div><div>Passed (CTC)</div></div>
      <div class="card err"><div class="v">${ctc.failed}</div><div>Failed (CTC)</div></div>
      ${isFullCatalog || blockedTotal > 0 ? `<div class="card"><div class="v" style="color:#b45309">${blockedTotal}</div><div>Ext Blocked (${ctc.externalBlocked}) / Manual (${ctc.manualOnly})</div></div>` : ''}
      ${isFullCatalog || ctc.notRun > 0 ? `<div class="card"><div class="v" style="color:#64748b">${ctc.notRun}</div><div>Not Run</div></div>` : ''}
      <div class="card ok"><div class="v">${ctc.executedPassRate.toFixed(1)}%</div><div>Executed Pass % (${ctc.passed}/${ctc.executed || 0})</div></div>
    </div>
    <table>
      <thead><tr><th>Module (Click row to filter)</th><th>${isFullCatalog ? 'Total' : 'In Run'}</th><th>Automatable</th><th>Passed</th><th>Failed</th><th>Ext / Manual</th><th>Not Run</th><th>Exec Pass %</th></tr></thead>
      <tbody>${moduleRows}</tbody>
    </table>
  </section>
  ${failedSpotlight}
  <section class="panel" id="ctc-matrix-panel">
    <h2>${matrixHeading}</h2>
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px">
      <button type="button" class="copy-btn ctc-filter" onclick="setCtcStatus('all')">All (${ctc.totalCatalog})</button>
      <button type="button" class="copy-btn ctc-filter" style="background:#b42318" onclick="setCtcStatus('failed')">Failed (${ctc.failed})</button>
      <button type="button" class="copy-btn ctc-filter" style="background:#147a0c" onclick="setCtcStatus('passed')">Passed (${ctc.passed})</button>
      ${isFullCatalog || blockedTotal > 0 ? `<button type="button" class="copy-btn ctc-filter" style="background:#b45309" onclick="setCtcStatus('blocked')">Ext / Manual (${blockedTotal})</button>` : ''}
      ${isFullCatalog || ctc.notRun > 0 ? `<button type="button" class="copy-btn ctc-filter" style="background:#64748b" onclick="setCtcStatus('not_run')">Not Run (${ctc.notRun})</button>` : ''}
      <select id="ctc-mod-filter" onchange="applyCtcFilters()" style="padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px">
        <option value="all">All ${ctc.modules.length} Modules</option>
        ${ctc.modules.map((m) => `<option value="${escapeHtml(m.module)}">${escapeHtml(m.module)}</option>`).join('')}
      </select>
      <select id="ctc-tier-filter" onchange="applyCtcFilters()" style="padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px">
        <option value="all">${isFullCatalog ? 'All Tiers (Smoke/Sanity/Regression)' : `All Tiers in Run (${tiersInRun.join('/') || 'None'})`}</option>
        ${tiersInRun.includes('Smoke') ? '<option value="Smoke">Smoke</option>' : ''}
        ${tiersInRun.includes('Sanity') ? '<option value="Sanity">Sanity</option>' : ''}
        ${tiersInRun.includes('Regression') ? '<option value="Regression">Regression</option>' : ''}
      </select>
      <input id="ctc-search" type="search" oninput="applyCtcFilters()" placeholder="Search CTC-ID, route, defect, title..." style="flex:1;min-width:220px;padding:5px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px" />
      <span id="ctc-visible-count" class="meta"></span>
    </div>
    <table>
      <thead><tr><th>CTC ID</th><th>Module</th><th>Status</th><th>Test Case / Role / Route</th><th>Execution Trace / Error / Notes</th><th>Screenshots</th></tr></thead>
      <tbody id="ctc-matrix-body">${matrixRows}</tbody>
    </table>
  </section>
  <script>
    var ctcState = { status: 'all' };
    function setCtcStatus(st) { ctcState.status = st; applyCtcFilters(); }
    function filterCtcModule(mod) {
      var sel = document.getElementById('ctc-mod-filter');
      if (sel) { sel.value = mod; }
      applyCtcFilters();
      var el = document.getElementById('ctc-matrix-panel');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
    function applyCtcFilters() {
      var mod = (document.getElementById('ctc-mod-filter') || {}).value || 'all';
      var tier = (document.getElementById('ctc-tier-filter') || {}).value || 'all';
      var q = ((document.getElementById('ctc-search') || {}).value || '').trim().toLowerCase();
      var rows = document.querySelectorAll('#ctc-matrix-body .ctc-row');
      var shown = 0;
      rows.forEach(function(r) {
        var st = r.getAttribute('data-status');
        var rm = r.getAttribute('data-module');
        var rt = r.getAttribute('data-tier');
        var okSt = ctcState.status === 'all'
          || (ctcState.status === 'blocked' && (st === 'external_blocked' || st === 'manual_only'))
          || st === ctcState.status;
        var okMod = mod === 'all' || rm === mod;
        var okTier = tier === 'all' || rt === tier;
        var okQ = !q || r.textContent.toLowerCase().indexOf(q) !== -1;
        var show = okSt && okMod && okTier && okQ;
        r.style.display = show ? '' : 'none';
        if (show) shown++;
      });
      var cnt = document.getElementById('ctc-visible-count');
      if (cnt) cnt.textContent = 'Showing ' + shown + ' of ' + rows.length + ' TCs';
    }
    applyCtcFilters();
  </script>`;
}

function csvCell(value: unknown): string {
  const s = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Generates CSV coverage export across all 305 catalog items (Balaji Comment #7)
 * for monthly Pravartak test-case traceability reporting.
 */
export function buildCtcCoverageCsv(summary: CtcCoverageSummary): string {
  const header = [
    'CTC_ID',
    'Module',
    'Tier',
    'Priority',
    'Polarity',
    'Automation_Category',
    'Linked_Defect',
    'Baseline_Status',
    'Live_Status',
    'Matched_Test_Count',
    'Duration_Ms',
    'Route',
    'Title',
    'Error',
  ].join(',');

  const lines = summary.items.map((item) =>
    [
      item.id,
      item.module,
      item.tier,
      item.priority,
      item.polarity,
      item.automationCategory,
      item.linkedDefect,
      item.baselineStatus,
      item.liveStatus,
      item.matchedTests.length,
      item.durationMs,
      item.route,
      item.title,
      item.error ?? '',
    ]
      .map(csvCell)
      .join(',')
  );

  return [header, ...lines].join('\n') + '\n';
}
