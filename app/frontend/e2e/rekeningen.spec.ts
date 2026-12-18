import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Wacht tot de pagina Rekeningen er staat: de kaarten én de grafiek (die laadt apart). */
async function wachtOpRekeningen(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'Betalen' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Nettovermogen' }).locator('svg path').first()).toBeAttached();
  await page.waitForTimeout(900);
}

test.describe('rekeningen', () => {
  test('toont de rekeningen in groepen met een verloop en de status ten opzichte van de bank', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/rekeningen');
    await wachtOpRekeningen(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Rekeningen' })).toBeVisible();
    for (const groep of ['Betalen', 'Sparen', 'Beleggen', 'Leningen & kaarten']) {
      await expect(page.getByRole('region', { name: groep })).toBeVisible();
    }
    // Kloppen is de norm: in de lijst geen label, wel samengevat. PayPal (verborgen) telt mee in de controle.
    await expect(page.getByText('Klopt met de bank')).toHaveCount(0);
    await expect(page.getByText('Wijkt af van de bank')).toHaveCount(0);
    await expect(page.getByText(/Alle 3 gekoppelde rekeningen kloppen met de bank/)).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('wisselt tussen nettovermogen en geld op rekeningen', async ({ page }) => {
    await page.goto('/rekeningen');
    await wachtOpRekeningen(page);
    await page.getByRole('radio', { name: 'Geld op rekeningen' }).click();
    await expect(page.getByRole('region', { name: 'Geld op rekeningen' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Geld op rekeningen' }).locator('svg path').first()).toBeAttached();
  });

  test('opent een rekening met saldo, bankcontrole en de laatste transacties, en gaat terug', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/rekeningen');
    await wachtOpRekeningen(page);
    await page.getByRole('link', { name: /Hoofdrekening/ }).click();
    await expect(page).toHaveURL(/\/rekeningen\/rek-hoofdrekening$/);
    await expect(page.getByRole('heading', { level: 1, name: /Hoofdrekening/ })).toBeVisible();
    const bank = page.getByRole('region', { name: 'Klopt het met de bank?' });
    await expect(bank).toBeVisible();
    await expect(bank.getByText('Klopt met de bank')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Saldo' }).locator('svg path').first()).toBeAttached();
    const lijst = page.getByRole('list', { name: 'Laatste transacties' });
    await expect(lijst.getByRole('listitem')).toHaveCount(12);
    await page.getByRole('link', { name: 'Alle rekeningen' }).click();
    await expect(page).toHaveURL(/\/rekeningen$/);
    expect(fouten).toEqual([]);
  });

  test('opent vanuit de laatste transacties het detailpaneel op de pagina Transacties', async ({ page }) => {
    await page.goto('/rekeningen/rek-hoofdrekening');
    const lijst = page.getByRole('list', { name: 'Laatste transacties' });
    await lijst.getByRole('button').first().click();
    await expect(page).toHaveURL(/\/transacties\?.*open=/);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('zegt dat een rekening niet bestaat', async ({ page }) => {
    await page.goto('/rekeningen/bestaat-niet');
    await expect(page.getByText('Deze rekening bestaat niet')).toBeVisible();
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/rekeningen');
    await wachtOpRekeningen(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van rekeningen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Rekeningen heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/rekeningen');
      await wachtOpRekeningen(page);
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`,
        ),
      ).toEqual([]);
    });

    test(`de pagina van één rekening heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/rekeningen/rek-hoofdrekening');
      await expect(page.getByRole('region', { name: 'Saldo' }).locator('svg path').first()).toBeAttached();
      await expect(page.getByRole('list', { name: 'Laatste transacties' })).toBeVisible();
      await page.waitForTimeout(900);
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`,
        ),
      ).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen rekeningen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`rekeningen (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/rekeningen');
      await wachtOpRekeningen(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/rekeningen-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
