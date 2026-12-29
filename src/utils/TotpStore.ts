import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '@models/types';

const SECRETS_FILE = path.resolve(process.cwd(), 'playwright', '.auth', 'totp-secrets.json');

interface TotpSecretsMap {
  byEmail?: Record<string, string>;
  byRole?: Partial<Record<UserRole, string>>;
}

/**
 * Local-only gitignored store (playwright/.auth/totp-secrets.json) for Base32 TOTP
 * secrets captured during first-time 2FA setup of automation-created accounts.
 * NEVER logged or written into reports/.
 */
export class TotpStore {
  private static load(): TotpSecretsMap {
    if (!fs.existsSync(SECRETS_FILE)) return {};
    try {
      return JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')) as TotpSecretsMap;
    } catch {
      return {};
    }
  }

  static save(role: UserRole, email: string, secret: string): void {
    const data = this.load();
    data.byEmail = data.byEmail ?? {};
    data.byRole = data.byRole ?? {};
    data.byEmail[email.toLowerCase()] = secret;
    data.byRole[role] = secret;
    fs.mkdirSync(path.dirname(SECRETS_FILE), { recursive: true });
    fs.writeFileSync(SECRETS_FILE, JSON.stringify(data, null, 2), 'utf8');
  }

  static get(role: UserRole, email?: string): string {
    const data = this.load();
    if (email && data.byEmail?.[email.toLowerCase()]) {
      return data.byEmail[email.toLowerCase()]!;
    }
    return data.byRole?.[role] ?? '';
  }
}
