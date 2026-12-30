import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { NodalAgencyPage } from '@pages/NodalAgencyPage';
import { PartnerPage } from '@pages/PartnerPage';
import { PicPage } from '@pages/PicPage';
import { AccountStore } from '@utils/AccountStore';
import { STATIC_DATA } from '@data/staticData';
import { ensureFreshRoleContext } from '@utils/sessionHelper';

test.describe('@partner @regression SWAYAM Plus Expanded Partner, PIC & Nodal Regression Suite', () => {
  test('@partner @regression [TC-PEOI-010, TC-P-001, TC-P-002, TC-PRE-030] Partner EOI Step-1 Boundaries & Public Directories', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      await page.goto(STATIC_DATA.routes.eoiPartner, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Become a SWAYAM Plus Partner/i);

      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(page.locator('main').getByText(/Organisation name is required|required/i).first()).toBeVisible({ timeout: 8_000 });

      await page.locator('main input[type="tel"]').first().fill('12345');
      await page.locator('main input[type="url"]').first().fill('not-a-valid-url');
      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(page.locator('main').getByText(/valid 10-digit|valid url|website/i).first()).toBeVisible({ timeout: 8_000 });

      for (const route of [STATIC_DATA.routes.partnersPublic, STATIC_DATA.routes.faqPublic]) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), route).toBe(200);
      }
    } finally {
      await ctx.close();
    }
  });

  test('@partner @regression [TC-PP-010, TC-CP-020, TC-PRE-001..010] Partner Portal Menus, Proposal Guards, Picklists Matrix & Registration Policies', async ({
    browser,
    request,
  }) => {
    const ctx = await ensureFreshRoleContext(browser, 'partner');
    const badPicklistPath = path.join(os.tmpdir(), `partner-bad-picklist-${Date.now()}.txt`);
    fs.writeFileSync(badPicklistPath, 'INVALID_JSON {{', 'utf8');
    try {
      const page = await ctx.newPage();
      const partner = new PartnerPage(page);

      await partner.verifyAllPortalMenus();

      // Proposal wizard Step 1 negative guard & no direct publish button
      await partner.openProposals();
      await expect(page.locator('main')).toContainText(/Propose courses|used this cycle/i);
      await expect(page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);
      await partner.expectProposalEmptyStep1Blocked();

      // Picklists sample JSON & invalid uploads (syntax + schema + bad code)
      const sampleRes = await request.get(`${page.url().split('/partner')[0]}/samples/picklist-sample-parent.json`);
      expect(sampleRes.status()).toBe(200);

      await partner.expectInvalidPicklistRejected(badPicklistPath);
      const fileIn = page.locator('input[type="file"]').first();
      await fileIn.setInputFiles({
        name: 'empty-schema.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ options: [] })),
      });
      await expect(page.locator('main')).toContainText(/1 to 80 characters/i);
      await fileIn.setInputFiles({
        name: 'bad-code.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ code: 'INVALID CODE!', label: 'Test', options: [{ value: 'a', label: 'A' }] })),
      });
      await expect(page.locator('main')).toContainText(/lowercase|letter|digit|hyphen/i);

      for (const builtIn of ['cag-offices', 'cag-stations', 'dexit-cities', 'degrees', 'skills', 'dexit-states']) {
        await expect(page.locator('main')).toContainText(builtIn);
      }

      // Enrollments filters & Course Registration tab
      await partner.openEnrollments();
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
      await expect(page.locator('main [role="combobox"], main button').filter({ hasText: /All courses/i }).first()).toBeVisible();

      const targetSlug = AccountStore.load().lastCourse?.slug || 'test-devops-and-ci-practice-290533';
      await partner.verifyCourseManageTabs(targetSlug);

      // Partner change cycle & unsupported /partner/organisation 404 check
      await partner.openCourseChanges();
      await expect(page.locator('main')).toContainText(/Change requests|Changes are open/i);
      const orgResp = await page.goto('/partner/organisation', { waitUntil: 'domcontentloaded' });
      expect(orgResp?.status()).toBe(404);
    } finally {
      if (fs.existsSync(badPicklistPath)) fs.unlinkSync(badPicklistPath);
      await ctx.close();
    }
  });

  test('@partner @regression [TC-INT-010..060, TC-PIC-010..030] Partner Integration (SSO, Credentials, Webhooks Guards) & PIC Portal RBAC', async ({
    browser,
  }) => {
    const partnerCtx = await ensureFreshRoleContext(browser, 'partner');
    try {
      const page = await partnerCtx.newPage();
      const partner = new PartnerPage(page);

      await partner.openIntegration();
      await expect(page.locator('main')).toContainText(/SSO|API|Credential|Integration/i);
      await partner.expectIntegrationInvalidSsoUrlBlocked();

      // Credential & Webhook modals validate required fields and dismiss safely
      for (const btnRe of [/create api credential/i, /add webhook/i]) {
        const trigger = page.getByRole('button', { name: btnRe }).first();
        if (await trigger.isVisible().catch(() => false)) {
          await trigger.click();
          const dlg = page.getByRole('dialog');
          await expect(dlg).toBeVisible({ timeout: 10_000 });
          await dlg.getByRole('button', { name: /create|add|save|submit|generate/i }).first().click();
          await expect(dlg).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(dlg).toBeHidden({ timeout: 5_000 });
        }
      }

      // Raw secrets must never render plaintext in overview
      const bodyText = await page.locator('main').innerText();
      expect(bodyText).not.toMatch(/whsec_[A-Za-z0-9_-]{12,}/);
    } finally {
      await partnerCtx.close();
    }

    const picCtx = await ensureFreshRoleContext(browser, 'pic');
    try {
      const page = await picCtx.newPage();
      const pic = new PicPage(page);
      await pic.openConsole();
      await expect(page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);
      for (const forbidden of ['/admin', '/partner', '/employer', '/agency']) {
        await page.goto(forbidden, { waitUntil: 'domcontentloaded' });
        expect(page.url()).toContain('/pic');
      }
    } finally {
      await picCtx.close();
    }
  });

  test('@partner @nodal @regression [TC-NA-001..046, TC-PRE-011..014] Nodal Agency (/agency) Queues, Status Pills & RBAC Isolation', async ({
    browser,
  }) => {
    const nodalCtx = await ensureFreshRoleContext(browser, 'nodal');
    try {
      const page = await nodalCtx.newPage();
      const nodal = new NodalAgencyPage(page);

      await nodal.openOverview();
      await expect(page.locator('main')).toContainText(/Exemption courses/i);

      await nodal.openExemptionRequests();
      await expect(page.locator('main')).toContainText(/Exemption requests/i);
      for (const pill of ['All', 'Pending', 'Approved', 'Rejected']) {
        const btn = page.getByRole('button', { name: new RegExp(`^${pill}$`, 'i') }).first();
        await expect(btn).toBeVisible();
        await btn.click();
      }

      await nodal.openEnrollmentReviews();
      await expect(page.locator('main')).toContainText(/Enrollment reviews/i);
      for (const pill of ['All', 'Pending', 'Approved', 'Declined']) {
        const btn = page.getByRole('button', { name: new RegExp(`^${pill}$`, 'i') }).first();
        await expect(btn).toBeVisible();
        await btn.click();
      }

      for (const forbidden of ['/admin', '/partner', '/employer', '/pic']) {
        await page.goto(forbidden, { waitUntil: 'domcontentloaded' });
        expect(page.url()).toContain('/agency');
      }
    } finally {
      await nodalCtx.close();
    }
  });
});
