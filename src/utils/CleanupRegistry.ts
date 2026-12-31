import fs from 'node:fs';
import path from 'node:path';

export interface DisposableEntityRecord {
  kind: 'partner' | 'employer' | 'course' | 'internship' | 'agency' | 'learner';
  identifier: string;
  label: string;
  workerIndex: number;
  recordedAt: string;
  teardownCommand?: string;
}

const REGISTRY_FILE = path.resolve(process.cwd(), 'reports', 'cleanup-registry.json');

/**
 * Tracks disposable entities created during automation runs on shared environments
 * so API/CLI teardown (`npm run partners:end-test`) can purge test data without polluting Preprod.
 */
export const CleanupRegistry = {
  record(entry: Omit<DisposableEntityRecord, 'recordedAt'>): void {
    const items = CleanupRegistry.load();
    items.push({ ...entry, recordedAt: new Date().toISOString() });
    fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(items, null, 2), 'utf8');
  },

  load(): DisposableEntityRecord[] {
    if (!fs.existsSync(REGISTRY_FILE)) return [];
    try {
      return JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8')) as DisposableEntityRecord[];
    } catch {
      return [];
    }
  },

  clear(): void {
    if (fs.existsSync(REGISTRY_FILE)) {
      fs.rmSync(REGISTRY_FILE, { force: true });
    }
  },
};
