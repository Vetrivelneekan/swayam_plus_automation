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
    const target = recipientEmail.trim().toLowerCase();
    const subjFilter = opts.subjectIncludes?.toLowerCase() ?? '';

    let matchedId: string | undefined;

    await expect
      .poll(
        async () => {
          const messages = await this.listMessages(60);
          const match = messages
            .filter((m) => {
              const toMatch = (m.To ?? []).some(
                (addr) => (addr.Address ?? '').trim().toLowerCase() === target
              );
              const subjMatch =
                !subjFilter || (m.Subject ?? '').toLowerCase().includes(subjFilter);
              const timeMatch = Date.parse(m.Created) >= afterMs;
              return toMatch && subjMatch && timeMatch;
            })
            .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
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
    timeoutMs = 90_000,
    knownMessageIds?: ReadonlySet<string>
  ): Promise<string> {
    const target = recipientEmail.trim().toLowerCase();
    const afterMs = afterIso ? Date.parse(afterIso) - 5_000 : 0;
    let otpDetail: MailpitMessageDetail | undefined;

    await expect
      .poll(
        async () => {
          const messages = await this.listMessages(60);
          const candidates = messages
            .filter((m) =>
              (!knownMessageIds || !knownMessageIds.has(m.ID)) &&
              (m.To ?? []).some(
                (addr) => (addr.Address ?? '').trim().toLowerCase() === target
              ) &&
              (knownMessageIds !== undefined || Date.parse(m.Created) >= afterMs)
            )
            .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created));

          for (const candidate of candidates.slice(0, 5)) {
            const detail = await this.getMessageDetail(candidate.ID);
            const combined =
              `${detail.Text ?? ''}\n${(detail.HTML ?? '').replace(/<[^>]+>/g, ' ')}`;
            if (/\b\d{6}\b/.test(combined)) {
              otpDetail = detail;
              return true;
            }
          }
          return false;
        },
        {
          timeout: timeoutMs,
          intervals: [1500, 2000, 3000],
          message: `Timed out waiting for Mailpit OTP to ${Env.maskEmail(recipientEmail)}`,
        }
      )
      .toBe(true);

    const combined =
      `${otpDetail?.Text ?? ''}\n${(otpDetail?.HTML ?? '').replace(/<[^>]+>/g, ' ')}`;
    const match = combined.match(/\b(\d{6})\b/);
    if (!match) {
      throw new Error(`Found Mailpit email for ${Env.maskEmail(recipientEmail)} but could not extract 6-digit OTP.`);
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
