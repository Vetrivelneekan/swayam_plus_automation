import fs from 'node:fs';
import path from 'node:path';

/**
 * Mandatory Test-Case-ID Traceability Auditor (Balaji Comment #7):
 * Verifies every test block in the mapped CTC, API, Setup, and Prod-Verify suites carries valid [CTC-...] tags
 * matching src/test-data/ctcCatalog.json, and ensures 0 Automated catalog cases are unmapped.
 */
const ROOT = process.cwd();
const catalogPath = path.resolve(ROOT, 'src', 'test-data', 'ctcCatalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

const catalogMap = new Map(catalog.map((c) => [c.id, c]));
const ID_GROUP_RE = /\[((?:CTC)-[A-Z0-9-]+(?:\s*,\s*(?:CTC)-[A-Z0-9-]+)*)\]/g;
const TEST_DECL_RE = /^\s*(?:test|setup)(?:\.only|\.skip)?\s*\(\s*(['"`])([\s\S]*?)\1/;

function collectSpecFiles(dir, pattern) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSpecFiles(full, pattern));
    } else if (pattern.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const targetSpecs = [
  ...collectSpecFiles(path.resolve(ROOT, 'tests', 'e2e'), /^(?:0[1-3]-.*-journey|ctc-\d{2}-.*)\.spec\.ts$/),
  ...collectSpecFiles(path.resolve(ROOT, 'tests', 'api'), /\.spec\.ts$/),
  ...collectSpecFiles(path.resolve(ROOT, 'tests', 'prod-verify'), /\.spec\.ts$/),
  ...collectSpecFiles(path.resolve(ROOT, 'tests', 'setup'), /\.setup\.ts$/),
];

const untaggedTests = [];
const unknownIds = [];
const coveredIds = new Set();
let totalTestsChecked = 0;

for (const file of targetSpecs) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const chunk = lines.slice(i, i + 4).join(' ');
    const m = chunk.match(TEST_DECL_RE);
    if (!m) continue;
    totalTestsChecked++;
    const title = m[2];
    const tags = [];
    for (const grp of title.matchAll(ID_GROUP_RE)) {
      for (const part of grp[1].split(',')) {
        const id = part.trim();
        if (id) tags.push(id);
      }
    }
    if (tags.length === 0) {
      untaggedTests.push(`${rel}:${i + 1} -> "${title.slice(0, 80)}"`);
    } else {
      for (const id of tags) {
        if (!catalogMap.has(id)) {
          unknownIds.push(`${id} in ${rel}:${i + 1}`);
        } else {
          coveredIds.add(id);
        }
      }
    }
  }
}

const unmappedAutomated = catalog
  .filter((c) => c.automationCategory === 'Automated' && !coveredIds.has(c.id))
  .map((c) => `${c.id} (${c.module})`);

const automatedCount = catalog.filter((c) => c.automationCategory === 'Automated').length;
const blockedCount = catalog.filter((c) => c.automationCategory === 'External Blocked').length;
const manualCount = catalog.filter((c) => c.automationCategory === 'Manual Only').length;

console.log('\n====================================================================');
console.log('  SWAYAM Plus Mandatory TC ID Traceability Audit (npm run tc:audit)');
console.log('====================================================================');
console.log(`  Specs scanned:      ${targetSpecs.length}`);
console.log(`  Test blocks found:  ${totalTestsChecked}`);
console.log(`  Catalog total:      ${catalog.length} (${automatedCount} Automated | ${blockedCount} Ext Blocked | ${manualCount} Manual Only)`);
console.log(`  Unique CTC mapped:  ${coveredIds.size} / ${automatedCount} Automated`);
console.log(`  Untagged tests:     ${untaggedTests.length}`);
console.log(`  Unknown CTC IDs:    ${unknownIds.length}`);
console.log(`  Unmapped Automated: ${unmappedAutomated.length}`);
console.log('====================================================================\n');

if (untaggedTests.length > 0) {
  console.error('ERROR: Untagged tests found (all tests MUST carry [CTC-...] tags):');
  untaggedTests.forEach((u) => console.error(`  - ${u}`));
}
if (unknownIds.length > 0) {
  console.error('ERROR: Unknown CTC IDs not present in ctcCatalog.json:');
  unknownIds.forEach((u) => console.error(`  - ${u}`));
}
if (unmappedAutomated.length > 0) {
  console.error('ERROR: Automated catalog entries with no matching spec tag:');
  unmappedAutomated.forEach((u) => console.error(`  - ${u}`));
}

if (untaggedTests.length > 0 || unknownIds.length > 0 || unmappedAutomated.length > 0) {
  process.exit(1);
}
console.log('PASS: 100% of Automated CTC cases are mapped and every test carries valid [CTC-...] IDs.');
