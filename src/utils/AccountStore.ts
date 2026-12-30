import fs from 'node:fs';
import path from 'node:path';

export interface SavedAccountRef {
  email: string;
  orgName?: string;
  slug?: string;
  updatedAt: string;
}

export interface NamingRegistry {
  sequence: number;
  usedNames: string[];
  usedEmails: string[];
}

export interface AccountsCache {
  partner?: SavedAccountRef;
  employer?: SavedAccountRef;
  pic?: SavedAccountRef;
  nodal?: SavedAccountRef;
  learner?: SavedAccountRef;
  lastCourse?: { title: string; slug: string; partnerSlug?: string; updatedAt: string };
  lastInternship?: { title: string; employerSlug?: string; updatedAt: string };
  namingRegistry?: NamingRegistry;
}

const CACHE_FILE = path.resolve(process.cwd(), 'reports', 'accounts-cache.json');
const MAX_HISTORY = 1000;

/**
 * Persists non-secret metadata (email, orgName, slug, latest course/internship) and a
 * naming deduplication ledger across runs inside gitignored `reports/accounts-cache.json`.
 * Guarantees newly generated partner, employer, course, internship, and learner identities
 * never duplicate names or emails used in prior runs.
 */
export class AccountStore {
  static load(): AccountsCache {
    if (!fs.existsSync(CACHE_FILE)) return {};
    try {
      return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) as AccountsCache;
    } catch {
      return {};
    }
  }

  private static save(data: AccountsCache): void {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), 'utf8');
  }

  private static ensureRegistry(cache: AccountsCache): NamingRegistry {
    if (!cache.namingRegistry) {
      cache.namingRegistry = { sequence: 0, usedNames: [], usedEmails: [] };
    }
    cache.namingRegistry.usedNames ??= [];
    cache.namingRegistry.usedEmails ??= [];
    return cache.namingRegistry;
  }

  private static utcMinuteSeed(): number {
    const now = new Date();
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    return Number(`${dd}${hh}${mm}`);
  }

  private static nextCodeFrom(registry: NamingRegistry, preferred?: number): number {
    const minNext = Math.max(registry.sequence + 1, this.utcMinuteSeed());
    const next = preferred && preferred >= minNext ? preferred : minNext;
    registry.sequence = next;
    return next;
  }

  private static collectUsedValues(cache: AccountsCache, kind: 'name' | 'email'): Set<string> {
    const reg = this.ensureRegistry(cache);
    const items =
      kind === 'name'
        ? [
            ...reg.usedNames,
            cache.partner?.orgName,
            cache.employer?.orgName,
            cache.lastCourse?.title,
            cache.lastInternship?.title,
          ]
        : [
            ...reg.usedEmails,
            cache.partner?.email,
            cache.employer?.email,
            cache.pic?.email,
            cache.learner?.email,
          ];
    return new Set(items.filter((v): v is string => Boolean(v?.trim())).map((v) => v.trim().toLowerCase()));
  }

  private static recordUnique(list: string[], value: string): string[] {
    const next = [...list, value];
    return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
  }

  /** Allocates a monotonic numeric run code (DDHHMM-seeded) persisted across runs. */
  static nextSequenceCode(): number {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    const code = this.nextCodeFrom(reg);
    this.save(cache);
    return code;
  }

  /**
   * Reserves an unused entity name by rotating across `pool` with a unique numeric code,
   * checking both `namingRegistry.usedNames` and cached entities to prevent duplicates.
   */
  static reserveUniqueName(
    pool: readonly string[],
    format: (item: string, code: number) => string,
    preferredCode?: number
  ): { name: string; code: number } {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    const used = this.collectUsedValues(cache, 'name');

    let code = this.nextCodeFrom(reg, preferredCode);
    const startIdx = (code - 1) % pool.length;
    let chosen = '';

    for (let offset = 0; offset < pool.length; offset++) {
      const candidate = format(pool[(startIdx + offset) % pool.length], code);
      if (!used.has(candidate.toLowerCase())) {
        chosen = candidate;
        break;
      }
    }

    while (!chosen) {
      code = this.nextCodeFrom(reg);
      const candidate = format(pool[(code - 1) % pool.length], code);
      if (!used.has(candidate.toLowerCase())) {
        chosen = candidate;
      }
    }

    reg.usedNames = this.recordUnique(reg.usedNames, chosen);
    this.save(cache);
    return { name: chosen, code };
  }

  /** Reserves a strictly unused lowercase email address and persists it in the registry. */
  static reserveUniqueEmail(localPrefix: string, domain: string, preferredCode?: number): string {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    const used = this.collectUsedValues(cache, 'email');

    let code = preferredCode ?? this.nextCodeFrom(reg);
    let candidate = `${localPrefix}.${code}@${domain}`.toLowerCase();
    while (used.has(candidate)) {
      code = this.nextCodeFrom(reg);
      candidate = `${localPrefix}.${code}@${domain}`.toLowerCase();
    }

    if (code > reg.sequence) reg.sequence = code;
    reg.usedEmails = this.recordUnique(reg.usedEmails, candidate);
    this.save(cache);
    return candidate;
  }

  static saveAccount(
    role: 'partner' | 'employer' | 'pic' | 'nodal' | 'learner',
    ref: Omit<SavedAccountRef, 'updatedAt'>
  ): void {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    if (ref.email) {
      const usedEmails = this.collectUsedValues(cache, 'email');
      if (!usedEmails.has(ref.email.trim().toLowerCase())) {
        reg.usedEmails = this.recordUnique(reg.usedEmails, ref.email);
      }
    }
    if (ref.orgName) {
      const usedNames = this.collectUsedValues(cache, 'name');
      if (!usedNames.has(ref.orgName.trim().toLowerCase())) {
        reg.usedNames = this.recordUnique(reg.usedNames, ref.orgName);
      }
    }
    cache[role] = { ...ref, updatedAt: new Date().toISOString() };
    this.save(cache);
  }

  static saveLastCourse(course: { title: string; slug: string; partnerSlug?: string }): void {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    const usedNames = this.collectUsedValues(cache, 'name');
    if (course.title && !usedNames.has(course.title.trim().toLowerCase())) {
      reg.usedNames = this.recordUnique(reg.usedNames, course.title);
    }
    cache.lastCourse = { ...course, updatedAt: new Date().toISOString() };
    this.save(cache);
  }

  static saveLastInternship(internship: { title: string; employerSlug?: string }): void {
    const cache = this.load();
    const reg = this.ensureRegistry(cache);
    const usedNames = this.collectUsedValues(cache, 'name');
    if (internship.title && !usedNames.has(internship.title.trim().toLowerCase())) {
      reg.usedNames = this.recordUnique(reg.usedNames, internship.title);
    }
    cache.lastInternship = { ...internship, updatedAt: new Date().toISOString() };
    this.save(cache);
  }
}
