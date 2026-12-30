import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies that playwright/.auth/admin.json exists, has an unexpired sp_session cookie,
 * and is accepted by Preprod GET /admin without redirecting to /login?stale=1.
 */
export async function isAdminAuthValid(baseUrl) {
  const adminAuth = path.resolve(process.cwd(), 'playwright', '.auth', 'admin.json');
  if (!fs.existsSync(adminAuth)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(adminAuth, 'utf8'));
    const session = (parsed.cookies ?? []).find((c) => c.name === 'sp_session');
    if (!session) return false;
    if (session.expires && session.expires * 1000 <= Date.now() + 60_000) return false;
    const cookieHeader = (parsed.cookies ?? []).map((c) => `${c.name}=${c.value}`).join('; ');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8_000);
    try {
      const res = await fetch(`${baseUrl}/admin`, {
        headers: { Cookie: cookieHeader },
        redirect: 'manual',
        signal: ctrl.signal,
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location') ?? '';
        if (/\/login/i.test(loc) || /stale=1/i.test(loc)) return false;
      }
      return res.status < 400;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
