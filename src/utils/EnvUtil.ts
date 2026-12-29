import type { UserRole } from '@models/types';

function readEnv(key: string, fallback = ''): string {
  return (process.env[key] ?? fallback).trim();
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export const Env = {
  get baseUrl(): string {
    return stripTrailingSlash(readEnv('BASE_URL', 'https://preprod.swayamplus.education.gov.in'));
  },
  get partnerLmsUrl(): string {
    return stripTrailingSlash(readEnv('PARTNER_LMS_URL', 'https://name-carpool-tribunal.ngrok-free.dev'));
  },
  get appEnv(): string {
    return readEnv('APP_ENV', 'preprod');
  },
  get headless(): boolean {
    if (process.argv.includes('--headed')) return false;
    return readEnv('HEADLESS', 'true').toLowerCase() !== 'false';
  },
  get createNewPartner(): boolean {
    return readEnv('CREATE_NEW_PARTNER', 'true').toLowerCase() === 'true';
  },
  get createNewEmployer(): boolean {
    return readEnv('CREATE_NEW_EMPLOYER', 'true').toLowerCase() === 'true';
  },
  get createNewLearner(): boolean {
    return readEnv('CREATE_NEW_LEARNER', 'true').toLowerCase() === 'true';
  },
  get mailpitUrl(): string {
    return stripTrailingSlash(readEnv('MAILPIT_URL', `${this.baseUrl}/mailpit`));
  },
  get mailpitUser(): string {
    return readEnv('MAILPIT_USER');
  },
  get mailpitPassword(): string {
    return readEnv('MAILPIT_PASSWORD');
  },
  get interactive2FA(): boolean {
    return readEnv('INTERACTIVE_2FA', 'true').toLowerCase() === 'true';
  },
  get cachePollTimeoutMs(): number {
    return Number(readEnv('CACHE_POLL_TIMEOUT_MS', '30000'));
  },
  get staticLearnerEmail(): string {
    return readEnv('STATIC_LEARNER_EMAIL');
  },
  get staticPartnerEmail(): string {
    return readEnv('STATIC_PARTNER_EMAIL');
  },
  get staticPartnerSlug(): string {
    return readEnv('STATIC_PARTNER_SLUG');
  },
  get staticNodalEmail(): string {
    return readEnv('STATIC_NODAL_EMAIL');
  },
  get staticPicEmail(): string {
    return readEnv('STATIC_PIC_EMAIL');
  },
  get staticEmployerEmail(): string {
    return readEnv('STATIC_EMPLOYER_EMAIL');
  },
  get staticEmployerSlug(): string {
    return readEnv('STATIC_EMPLOYER_SLUG');
  },
  get staticAdminEmail(): string {
    return readEnv('STATIC_ADMIN_EMAIL');
  },
  get smokeFreeCourseTitle(): string {
    return readEnv('SMOKE_FREE_COURSE_TITLE', 'Overview of Chennai super kings');
  },
  get smokeSearchTerm(): string {
    return readEnv('SMOKE_SEARCH_TERM', 'ICC');
  },
  get liveCourseSlug(): string {
    return readEnv('LIVE_COURSE_SLUG', 'icc-action-dynamics');
  },
  get liveInternshipTitle(): string {
    return readEnv('LIVE_INTERNSHIP_TITLE', 'KT Demo Cloud Operations Intern');
  },
  getTotpSecret(role: UserRole): string {
    const map: Record<UserRole, string> = {
      learner: 'TOTP_SECRET_LEARNER',
      partner: 'TOTP_SECRET_PARTNER',
      nodal: 'TOTP_SECRET_NODAL',
      pic: 'TOTP_SECRET_PIC',
      employer: 'TOTP_SECRET_EMPLOYER',
      admin: 'TOTP_SECRET_ADMIN',
    };
    return readEnv(map[role]);
  },
  /** Rewrite hardcoded prod links found in preprod Mailpit emails to the active BASE_URL. */
  rewriteToActiveHost(url: string): string {
    const target = new URL(this.baseUrl);
    const parsed = new URL(url);
    if (parsed.hostname === 'swayamplus.education.gov.in' && target.hostname !== parsed.hostname) {
      parsed.protocol = target.protocol;
      parsed.hostname = target.hostname;
      parsed.port = target.port;
    }
    return parsed.toString();
  },
  maskEmail(email: string): string {
    const [user, domain] = email.split('@');
    if (!domain) return '***';
    return `${user.slice(0, 2)}***@${domain}`;
  },
  assertMailpitConfigured(): void {
    if (!this.mailpitUrl || !this.mailpitUser || !this.mailpitPassword) {
      throw new Error(
        'Mailpit credentials missing. Set MAILPIT_URL, MAILPIT_USER, and MAILPIT_PASSWORD in .env (never commit .env).'
      );
    }
  },
};
