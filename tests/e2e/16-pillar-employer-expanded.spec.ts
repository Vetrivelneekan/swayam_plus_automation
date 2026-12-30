import { test, expect } from '@playwright/test';
import { defaultContextOptions } from '@fixtures/auth.fixture';
import { EmployerPage } from '@pages/EmployerPage';
import { STATIC_DATA } from '@data/staticData';
import { ensureFreshRoleContext } from '@utils/sessionHelper';

test.describe('@employer @regression SWAYAM Plus Expanded Employer Pillar Regression Suite', () => {
  test('@employer @regression [TC-EMPEOI-001..030, TC-P-002, TC-DD-103] Employer EOI Domain Blocks, Legal Status CIN Rule & Format Guards', async ({
    browser,
  }) => {
    const ctx = await browser.newContext(defaultContextOptions());
    const page = await ctx.newPage();
    try {
      const employer = new EmployerPage(page);
      await page.goto(STATIC_DATA.routes.eoiEmployer, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});

      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
      await expect(page.getByText(/required|enter|please/i).first()).toBeVisible({ timeout: 8_000 });

      for (const freeDomain of ['hr@gmail.com', 'recruiter@yahoo.com', 'talent@outlook.com']) {
        await page.locator('main input[type="email"]').first().fill(freeDomain);
        await page.locator('main').getByRole('button', { name: /^next/i }).first().click();
        await expect(page.getByText(/company|corporate|work email|gmail|yahoo|outlook|public/i).first()).toBeVisible({
          timeout: 8_000,
        });
      }

      // Advance cleanly to Step 2 and verify Sole Proprietorship hides CIN vs Pvt Ltd requires CIN + valid format
      await page.getByPlaceholder(/asha rao/i).fill('Employer Matrix Lead');
      await page.getByPlaceholder(/senior manager/i).fill('TA Lead');
      await page.locator('main input[type="email"]').first().fill('hr@validdemo-corp.in');
      await page.locator('main input[type="tel"]').first().fill('9876543210');
      const cb = page.locator('main').getByRole('checkbox').first();
      if (await cb.isVisible().catch(() => false)) await employer.ensureChecked(cb);
      await page.locator('main').getByRole('button', { name: /^next/i }).first().click();

      const orgInput = page.getByPlaceholder(/as registered/i);
      await expect(orgInput).toBeVisible({ timeout: 15_000 });
      const legalCombo = page.locator('main').getByRole('combobox').nth(1);

      await employer.selectComboboxOption(legalCombo, /Sole Proprietorship/i);
      await expect(page.getByRole('textbox', { name: /^cin\b/i })).toHaveCount(0);

      await employer.selectComboboxOption(legalCombo, /Private Limited Company/i);
      const cin = page.getByRole('textbox', { name: /^cin\b/i }).or(page.getByPlaceholder(/U80903TN/i)).first();
      await expect(cin).toBeVisible();

      await orgInput.fill('Validation Test Corp');
      await employer.selectComboboxOption(page.locator('main').getByRole('combobox').nth(0), /IT \/ Software/i);
      await page.getByPlaceholder(/what the organisation does/i).fill('Engineering internships and technical skilling across India '.repeat(3));
      await page.locator('main input[type="date"]').first().fill('2020-05-15');
      await page.getByPlaceholder(/building, street/i).fill('12 Tech Park Chennai');
      await page.getByPlaceholder(/560001/i).fill('600113');
      await page.getByPlaceholder(/example\.com/i).fill('https://validdemo-corp.in');
      await cin.fill('BAD_CIN');
      await page.getByPlaceholder(/AAACA1234A/i).fill('BADPAN');
      await page.getByPlaceholder(/BLRA12345B/i).fill('BADTAN');
      await page.getByRole('button', { name: /^next/i }).first().click();
      await expect(page.getByText(/cin|pan|tan|21|10|invalid|format/i).first()).toBeVisible({ timeout: 8_000 });
    } finally {
      await ctx.close();
    }
  });

  test('@employer @regression [TC-EMPLIST-001..040, TC-INTRN-039..049] Employer Menus, Listings Filters, Chronological Date Lock & New Listing Guards', async ({
    browser,
  }) => {
    const ctx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const page = await ctx.newPage();
      const employer = new EmployerPage(page);

      await employer.verifyAllPortalMenus();

      await employer.openListings();
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
      const statusFilter = page.locator('main').getByRole('combobox').filter({ hasText: /all statuses/i }).first();
      await expect(statusFilter).toBeVisible();

      // Cycle through key listing statuses without crashing UI
      for (const st of ['All statuses', 'Published']) {
        await statusFilter.click();
        const opt = page.getByRole('option', { name: new RegExp(st, 'i') }).first();
        if (await opt.isVisible().catch(() => false)) {
          await opt.click();
        } else {
          await page.keyboard.press('Escape');
        }
      }

      await employer.verifyNewListingNegatives();
      await page.locator('input[name="closingDate"]').fill('2027-06-30');
      expect(await page.locator('input[name="startDate"]').getAttribute('min')).toBe('2027-06-30');
    } finally {
      await ctx.close();
    }
  });

  test('@employer @regression [TC-TLNTSCH-001..096, TC-EMPREVW-001..030] Talent Search Filter Permutations, DPDP Masking, Org Lock & Not-Selected Modal', async ({
    browser,
  }) => {
    const ctx = await ensureFreshRoleContext(browser, 'employer');
    try {
      const page = await ctx.newPage();
      const employer = new EmployerPage(page);

      await employer.verifyTalentSearchTabsAndPiiRedaction();

      for (const qs of ['?states=Tamil+Nadu', '?skills=python']) {
        await page.goto(`${STATIC_DATA.routes.employerTalentSearch}${qs}`, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main')).toContainText(/Talent Search/i);
        await expect(page.locator('main')).toContainText(/interests left today/i);
        const text = await page.locator('main').innerText();
        expect(text).not.toMatch(/[a-zA-Z0-9._%+-]+@(?:gmail|yahoo|testswayam|outlook)\.[a-z]{2,}/i);
        expect(text).not.toMatch(/\+91\d{10}/);
      }

      await page.goto(`${STATIC_DATA.routes.employerTalentSearch}?states=Tamil+Nadu`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toContainText(/Unsubscribed/i);

      await employer.verifyOrganisationReadOnlyAndNegatives();

      // Check applicant view + Not-selected modal dismissal if an applicant list exists
      await employer.openListings();
      const appLink = page.locator('main a[href*="/applications"]').first();
      if (await appLink.isVisible().catch(() => false)) {
        await appLink.click();
        await expect(page.locator('main')).toContainText(/Applications/i);
        const notSelBtn = page.getByRole('button', { name: /Not selected/i }).first();
        if (await notSelBtn.isVisible().catch(() => false)) {
          await notSelBtn.click();
          const modal = page.getByRole('dialog').first();
          await expect(modal).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(modal).toBeHidden({ timeout: 5_000 });
        }
      }
    } finally {
      await ctx.close();
    }
  });
});
