import fs from 'node:fs';
import path from 'node:path';
import { test } from '@fixtures/app.fixture';
import type { UserRole } from '@models/types';
import { Env } from '@utils/EnvUtil';
import { STATIC_DATA } from '@data/staticData';

const ROLE_ACCOUNTS: Array<{ role: UserRole; email: () => string }> = [
  { role: 'learner', email: () => Env.staticLearnerEmail },
  { role: 'partner', email: () => Env.staticPartnerEmail },
  { role: 'nodal', email: () => Env.staticNodalEmail },
  { role: 'pic', email: () => Env.staticPicEmail },
  { role: 'employer', email: () => Env.staticEmployerEmail },
  { role: 'admin', email: () => Env.staticAdminEmail },
];

for (const entry of ROLE_ACCOUNTS) {
  test(`[REQ-AUTH-${entry.role.toUpperCase()}] Authenticate static ${entry.role} account and save storageState`, async ({
    page,
    loginPage,
    mailpitApi,
  }) => {
    const email = entry.email();
    test.skip(!email, `STATIC_${entry.role.toUpperCase()}_EMAIL is unset in .env`);
    test.skip(
      !Env.mailpitUser || !Env.mailpitPassword,
      'MAILPIT_USER and MAILPIT_PASSWORD must be configured in .env for OTP login'
    );

    const authFile = STATIC_DATA.authFile(entry.role);
    fs.mkdirSync(path.dirname(authFile), { recursive: true });

    await loginPage.completeLoginWithMailpit(email, entry.role, mailpitApi);
    await page.context().storageState({ path: authFile });
  });
}
