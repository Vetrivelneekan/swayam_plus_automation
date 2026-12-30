import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { isAdminAuthValid } from './lib/admin-auth.mjs';

function parseArgs() {
  const opts = {
    dryRun: false,
    headed: false,
    limit: Infinity,
  };
  for (const arg of process.argv.slice(2)) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--headed') opts.headed = true;
    else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice(8));
      if (Number.isFinite(n) && n > 0) opts.limit = n;
    }
  }
  return opts;
}

function isAutomatedTestPartner(partner) {
  const name = String(partner.name || '').trim();
  const id = String(partner.id || '').trim();
  return /^test partner\b/i.test(name) || /^test-partner-/i.test(id);
}

function pruneEndedFromCache(endedIds) {
  const endedSet = new Set(endedIds);
  const cachePath = path.resolve(process.cwd(), 'reports', 'accounts-cache.json');
  if (fs.existsSync(cachePath)) {
    try {
      const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      let changed = false;
      if (cache.partner?.slug && endedSet.has(cache.partner.slug)) {
        delete cache.partner;
        changed = true;
        const partnerAuth = path.resolve(process.cwd(), 'playwright', '.auth', 'partner.json');
        if (fs.existsSync(partnerAuth)) fs.rmSync(partnerAuth, { force: true });
      }
      if (cache.lastCourse?.partnerSlug && endedSet.has(cache.lastCourse.partnerSlug)) {
        delete cache.lastCourse;
        changed = true;
      }
      if (changed) {
        fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
        console.log('Cleaned stale ended partner references from reports/accounts-cache.json.');
      }
    } catch {
      // ignore malformed cache
    }
  }
}

async function fetchActivePartners(page) {
  await page.goto('/admin/partners', { waitUntil: 'domcontentloaded' });
  return page.evaluate(async () => {
    const out = [];
    for (let pageNum = 1; pageNum <= 50; pageNum++) {
      const res = await fetch(`/api/v1/partner/admin/partners?page=${pageNum}&limit=50&status=ACTIVE`);
      if (!res.ok) throw new Error(`GET /api/v1/partner/admin/partners?page=${pageNum} returned ${res.status}`);
      const json = await res.json();
      const rows = json.data || [];
      if (rows.length === 0) break;
      out.push(...rows);
      if (json.meta && !json.meta.hasNext) break;
      if (rows.length < 50 && !(json.meta?.totalPages > pageNum)) break;
    }
    return out;
  });
}

async function openEndPartnershipDialogWithSlug(page, partnerId) {
  await page.goto(`/admin/partners/${encodeURIComponent(partnerId)}`, { waitUntil: 'domcontentloaded' });
  const endBtn = page.getByRole('button', { name: /^end partnership$/i }).first();
  await endBtn.waitFor({ state: 'visible', timeout: 15_000 });
  await endBtn.click();

  const dlg = page.getByRole('dialog').first();
  await dlg.waitFor({ state: 'visible', timeout: 10_000 });
  const confirmBtn = dlg.getByRole('button', { name: /^end partnership$/i }).last();
  if (!(await confirmBtn.isDisabled())) {
    throw new Error(`Expected confirm button disabled before typing slug for ${partnerId}`);
  }

  await dlg.locator('input').first().fill(partnerId);
  await page.waitForFunction(
    () => {
      const btns = Array.from(document.querySelectorAll('[role="dialog"] button'));
      const last = btns.filter((b) => /^end partnership$/i.test((b.textContent || '').trim())).pop();
      return Boolean(last && !last.hasAttribute('disabled'));
    },
    undefined,
    { timeout: 5_000 }
  );
  if (await confirmBtn.isDisabled()) {
    throw new Error(`Confirm button remained disabled after typing slug "${partnerId}"`);
  }
  return { dlg, confirmBtn };
}

async function main() {
  const opts = parseArgs();
  const baseUrl = (process.env.BASE_URL ?? 'https://preprod.swayamplus.education.gov.in').replace(/\/+$/, '');

  if (!(await isAdminAuthValid(baseUrl))) {
    console.error('\n[AUTH REQUIRED] Admin session (playwright/.auth/admin.json) is missing or expired.');
    console.error('Run `npm run auth:admin` first (email OTP via Mailpit is automatic; enter 6-digit Authenticator code).\n');
    process.exit(1);
  }

  const adminAuthPath = path.resolve(process.cwd(), 'playwright', '.auth', 'admin.json');
  const browser = await chromium.launch({ headless: !opts.headed });
  const ctx = await browser.newContext({
    storageState: adminAuthPath,
    baseURL: baseUrl,
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
  });
  const page = await ctx.newPage();

  try {
    console.log(`\nScanning active partners on ${baseUrl}...`);
    const allActive = await fetchActivePartners(page);
    const targets = allActive.filter(isAutomatedTestPartner).slice(0, opts.limit);

    console.log(`Found ${allActive.length} total ACTIVE partners; ${targets.length} matching "Test Partner":`);
    targets.forEach((p, idx) => {
      console.log(`  ${String(idx + 1).padStart(2, ' ')}. ${p.id}  ("${p.name}")`);
    });

    if (targets.length === 0) {
      console.log('\nNothing to end.');
      return;
    }

    if (opts.dryRun) {
      const sample = targets[0];
      await openEndPartnershipDialogWithSlug(page, sample.id);
      await page.keyboard.press('Escape');
      console.log(`\n[DRY RUN] Verified End partnership modal & slug guard on ${sample.id}. No partnerships were modified.`);
      return;
    }

    console.log('\nEnding partnerships...');
    const endedIds = [];
    const failed = [];

    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      const prefix = `[${i + 1}/${targets.length}]`;
      try {
        const { dlg, confirmBtn } = await openEndPartnershipDialogWithSlug(page, p.id);
        const apiPromise = page
          .waitForResponse(
            (res) => res.request().method() !== 'GET' && res.url().includes(p.id),
            { timeout: 20_000 }
          )
          .catch(() => null);
        await confirmBtn.click();
        const apiRes = await apiPromise;
        await dlg.waitFor({ state: 'hidden', timeout: 15_000 });

        if (apiRes && !apiRes.ok()) {
          throw new Error(`HTTP ${apiRes.status()} from ${apiRes.url()}`);
        }
        endedIds.push(p.id);
        console.log(`${prefix} ENDED ${p.id} ("${p.name}")${apiRes ? ` -> HTTP ${apiRes.status()}` : ''}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failed.push({ id: p.id, error: msg });
        console.error(`${prefix} FAILED ${p.id}: ${msg}`);
        await page.keyboard.press('Escape').catch(() => {});
      }
    }

    if (endedIds.length > 0) {
      pruneEndedFromCache(endedIds);
    }

    console.log(`\nSummary: ${endedIds.length} ended, ${failed.length} failed (out of ${targets.length} targeted).`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await ctx.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
