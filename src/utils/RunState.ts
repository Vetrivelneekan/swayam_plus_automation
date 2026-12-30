import fs from 'node:fs';
import path from 'node:path';
import type { RunAccountEntry, RunEntityEntry, RunStateData, UserRole } from '@models/types';

const REPORTS_DIR = path.resolve(process.cwd(), 'reports');
const STATE_FILE = path.join(REPORTS_DIR, 'run-state-latest.json');

/**
 * Tracks every account & entity created or reused within an automation run
 * so downstream steps (Partner -> PIC -> Admin -> Learner, Employer -> Learner)
 * always reuse the exact same accounts and slugs.
 * NEVER stores passwords, OTPs, cookies, or TOTP secrets.
 */
export class RunState {
  private static loadOrInit(): RunStateData {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    if (fs.existsSync(STATE_FILE)) {
      try {
        return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as RunStateData;
      } catch {
        // fall through to fresh init
      }
    }
    return {
      runId: process.env.PW_RUN_ID ?? `run-${Date.now()}`,
      startedAt: new Date().toISOString(),
      suite: process.env.PW_SUITE_LABEL ?? 'playwright',
      accounts: [],
      entities: [],
    };
  }

  static reset(suite: string): void {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    const fresh: RunStateData = {
      runId: process.env.PW_RUN_ID ?? `run-${Date.now()}`,
      startedAt: new Date().toISOString(),
      suite,
      accounts: [],
      entities: [],
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(fresh, null, 2), 'utf8');
  }

  static recordAccount(entry: Omit<RunAccountEntry, 'createdAt'>): void {
    const state = this.loadOrInit();
    const existingIdx = state.accounts.findIndex(
      (a) => a.role === entry.role && a.email.toLowerCase() === entry.email.toLowerCase()
    );
    const prevCodes = existingIdx >= 0 ? state.accounts[existingIdx].recoveryCodes : undefined;
    const full: RunAccountEntry = {
      ...entry,
      ...(entry.recoveryCodes?.length ? { recoveryCodes: entry.recoveryCodes } : prevCodes?.length ? { recoveryCodes: prevCodes } : {}),
      createdAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      state.accounts[existingIdx] = full;
    } else {
      state.accounts.push(full);
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  }

  static recordRecoveryCodes(role: UserRole, email: string, recoveryCodes: string[]): void {
    const clean = Array.from(new Set(recoveryCodes.map((c) => c.trim()).filter(Boolean)));
    if (!clean.length) return;
    const state = this.loadOrInit();
    const existingIdx = state.accounts.findIndex(
      (a) => a.role === role && (!email || a.email.toLowerCase() === email.toLowerCase())
    );
    if (existingIdx >= 0) {
      state.accounts[existingIdx] = {
        ...state.accounts[existingIdx],
        recoveryCodes: clean,
      };
    } else {
      state.accounts.push({
        role,
        email,
        mode: 'fresh',
        recoveryCodes: clean,
        createdAt: new Date().toISOString(),
        notes: 'Captured during 2FA setup',
      });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  }

  static recordEntity(entry: Omit<RunEntityEntry, 'recordedAt'>): void {
    const state = this.loadOrInit();
    const existingIdx = state.entities.findIndex(
      (e) => e.kind === entry.kind && e.title === entry.title
    );
    const full: RunEntityEntry = { ...entry, recordedAt: new Date().toISOString() };
    if (existingIdx >= 0) {
      state.entities[existingIdx] = full;
    } else {
      state.entities.push(full);
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  }

  static getLatest(): RunStateData | null {
    if (!fs.existsSync(STATE_FILE)) return null;
    try {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as RunStateData;
    } catch {
      return null;
    }
  }
}
