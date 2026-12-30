import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import * as OTPAuth from 'otpauth';
import type { Page } from '@playwright/test';
import type { UserRole } from '@models/types';
import { Env } from './EnvUtil';

/**
 * Extracts displayed 2FA backup/recovery codes from the active onboarding screen
 * before confirming "I've saved them". Handles grid tiles, <code>/<pre>/<li> lists,
 * data-URI downloads, and hyphenated/alphanumeric recovery code text blocks.
 */
export async function extractRecoveryCodesFromPage(page: Page): Promise<string[]> {
  const candidates = await page.evaluate(() => {
    const main = document.querySelector('main') || document.body;
    if (!main) return { structured: [] as string[], dataHref: '', text: '' };

    const structured: string[] = [];
    const els = main.querySelectorAll(
      'code, pre, kbd, li, [data-testid*="recovery" i], [class*="mono" i], [class*="grid" i] > div, [class*="grid" i] > span'
    );
    for (const el of Array.from(els)) {
      if (el.querySelector('button, input, a')) continue;
      const raw = (el.textContent || '').trim();
      if (!raw || raw.length > 64) continue;
      for (const line of raw.split(/[\r\n,\s]+/)) {
        const cleaned = line.replace(/^\d+[.)]\s*/, '').trim();
        if (cleaned) structured.push(cleaned);
      }
    }

    const dl = main.querySelector('a[download][href^="data:"]') as HTMLAnchorElement | null;
    const dataHref = dl?.getAttribute('href') || '';
    const text = (main as HTMLElement).innerText || '';
    return { structured, dataHref, text };
  });

  const seen = new Set<string>();
  const addToken = (tok: string, requireMixedOrHyphen: boolean) => {
    const clean = tok.trim();
    if (!clean || clean.length < 7 || clean.length > 24) return;
    if (/^(20\d{2}|step|code|save|saved|copy|download|recovery|backup)$/i.test(clean)) return;
    const hasHyphenToken = /^[A-Za-z0-9]{3,8}(?:-[A-Za-z0-9]{3,8})+$/.test(clean) && !/^\d{4}-\d{2}/.test(clean);
    const hasMixedAlnum = /^(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{8,20}$/.test(clean);
    const isPlainAlpha = /^[A-Za-z]{8,16}$/.test(clean);
    if (hasHyphenToken || hasMixedAlnum || (!requireMixedOrHyphen && isPlainAlpha)) {
      seen.add(clean);
    }
  };

  if (candidates.dataHref) {
    const commaIdx = candidates.dataHref.indexOf(',');
    if (commaIdx >= 0) {
      const payload = decodeURIComponent(candidates.dataHref.slice(commaIdx + 1));
      for (const tok of payload.split(/[\r\n,\s]+/)) {
        addToken(tok, false);
      }
    }
  }

  for (const tok of candidates.structured) {
    addToken(tok, false);
  }

  if (seen.size === 0 && /recovery|backup|saved them|save these codes/i.test(candidates.text)) {
    const hyphenMatches = candidates.text.match(/\b[A-Za-z0-9]{4,8}-[A-Za-z0-9]{4,8}\b/g) || [];
    for (const m of hyphenMatches) addToken(m, true);

    const mixedMatches = candidates.text.match(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{8,16}\b/g) || [];
    for (const m of mixedMatches) addToken(m, true);
  }

  return Array.from(seen);
}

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
