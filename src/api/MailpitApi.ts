import { expect, type APIRequestContext } from '@playwright/test';
import type { MailpitMessageDetail, MailpitMessageSummary } from '@models/types';
import { Env } from '@utils/EnvUtil';
import { BaseApi } from './BaseApi';

/**
 * Mailpit REST API client for retrieving preprod passwordless 6-digit OTP codes
 * and verifying lifecycle notification emails.
 * Credentials are read strictly from process.env (Basic Auth) — never hardcoded or logged.
 */
export class MailpitApi extends BaseApi {
  constructor(request: APIRequestContext) {
    super(request, Env.mailpitUrl);
  }

  private authHeaders(): Record<string, string> {
    Env.assertMailpitConfigured();
    const token = Buffer.from(`${Env.mailpitUser}:${Env.mailpitPassword}`, 'utf8').toString('base64');
    return { Authorization: `Basic ${token}` };
  }

  async listMessages(limit = 50): Promise<MailpitMessageSummary[]> {
    const res = await this.get(`/api/v1/messages?limit=${limit}`, this.authHeaders());
    expect(res.ok(), `Mailpit listMessages failed with HTTP ${res.status()}`).toBeTruthy();
    const body = (await res.json()) as { messages?: MailpitMessageSummary[] };
    return body.messages ?? [];
  }

  async getMessageDetail(id: string): Promise<MailpitMessageDetail> {
    const res = await this.get(`/api/v1/message/${encodeURIComponent(id)}`, this.authHeaders());
    expect(res.ok(), `Mailpit getMessageDetail failed with HTTP ${res.status()}`).toBeTruthy();
    return (await res.json()) as MailpitMessageDetail;
  }

  async waitForMessage(
    recipientEmail: string,
    opts: { subjectIncludes?: string; afterIso?: string; timeoutMs?: number } = {}
  ): Promise<MailpitMessageDetail> {
    const timeoutMs = opts.timeoutMs ?? 45_000;
    const afterMs = opts.afterIso ? Date.parse(opts.afterIso) - 5_000 : 0;
    const target = recipientEmail.toLowerCase();
    const subjFilter = opts.subjectIncludes?.toLowerCase() ?? '';

    let matchedId: string | undefined;

    await expect
      .poll(
        async () => {
          const messages = await this.listMessages(60);
          const match = messages.find((m) => {
            const toMatch = m.To.some((addr) => addr.Address.toLowerCase() === target);
            const subjMatch = !subjFilter || m.Subject.toLowerCase().includes(subjFilter);
            const timeMatch = Date.parse(m.Created) >= afterMs;
            return toMatch && subjMatch && timeMatch;
          });
          matchedId = match?.ID;
          return Boolean(matchedId);
        },
        {
          timeout: timeoutMs,
          intervals: [1500, 2000, 3000],
          message: `Timed out waiting for Mailpit email to ${Env.maskEmail(recipientEmail)}${subjFilter ? ` matching "${subjFilter}"` : ''}`,
        }
      )
      .toBe(true);

    return this.getMessageDetail(matchedId!);
  }

  /** Extracts the latest 6-digit SWAYAM Plus OTP code WITHOUT logging it. */
  async waitForOtp(
    recipientEmail: string,
    afterIso?: string,
    timeoutMs = 45_000
  ): Promise<string> {
    const detail = await this.waitForMessage(recipientEmail, {
      subjectIncludes: 'sign-in code',
      afterIso,
      timeoutMs,
    });
    const combined = `${detail.Text}\n${detail.HTML.replace(/<[^>]+>/g, ' ')}`;
    const match = combined.match(/\b(\d{6})\b/);
    if (!match) {
      throw new Error(`Found sign-in email for ${Env.maskEmail(recipientEmail)} but could not extract 6-digit OTP.`);
    }
    return match[1];
  }

  /** Extracts a partner due diligence link (rewriting prod host -> active preprod host). */
  async waitForDueDiligenceLink(recipientEmail: string, afterIso?: string): Promise<string> {
    const detail = await this.waitForMessage(recipientEmail, {
      subjectIncludes: 'due diligence',
      afterIso,
    });
    const raw = `${detail.Text}\n${detail.HTML}`;
    const match = raw.match(/https?:\/\/[^\s"'<>]+\/partner-application\/[A-Za-z0-9_-]+/);
    if (!match) {
      throw new Error(`Due diligence email found for ${Env.maskEmail(recipientEmail)} but link not matched.`);
    }
    return Env.rewriteToActiveHost(match[0]);
  }
}
