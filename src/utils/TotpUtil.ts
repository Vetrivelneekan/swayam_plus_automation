import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import * as OTPAuth from 'otpauth';
import type { UserRole } from '@models/types';
import { Env } from './EnvUtil';

/**
 * Resolves a 6-digit TOTP authenticator code for mandatory 2FA roles.
 * 1. If TOTP_SECRET_<ROLE> is configured in process.env (CI/Jenkins or local .env), generates via otpauth.
 * 2. Otherwise, when INTERACTIVE_2FA=true on a TTY, prompts the user directly in the terminal.
 * Codes are NEVER printed or logged back.
 */
export async function resolveTotpCode(role: UserRole, accountEmail: string): Promise<string> {
  const secret = Env.getTotpSecret(role).replace(/\s+/g, '');
  if (secret) {
    const totp = new OTPAuth.TOTP({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    return totp.generate();
  }

  if (!Env.interactive2FA || !input.isTTY) {
    throw new Error(
      `2FA TOTP required for role "${role}" (${Env.maskEmail(accountEmail)}), ` +
      `but TOTP_SECRET_${role.toUpperCase()} is unset and interactive prompting is disabled.`
    );
  }

  const rl = readline.createInterface({ input, output });
  try {
    const answer = (
      await rl.question(
        `\n[2FA REQUIRED] Enter 6-digit Authenticator TOTP for ${role.toUpperCase()} (${Env.maskEmail(accountEmail)}): `
      )
    ).trim();
    if (!/^\d{6}$/.test(answer)) {
      throw new Error('Invalid TOTP format — expected exactly 6 digits.');
    }
    return answer;
  } finally {
    rl.close();
  }
}
