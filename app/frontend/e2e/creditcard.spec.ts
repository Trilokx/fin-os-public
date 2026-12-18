import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

const KOP = 'Datum;Naam / Omschrijving;Mutatiesoort;Af Bij;Bedrag (EUR);Mededelingen;Kaartnummer';

async function upload(page: Page, naam: string) {
  const regels = [KOP, `2026-09-29;${naam} A;Betaling;Af;12,34;;2124`, `2026-09-29;${naam} B;Betaling;Af;5,67;;2124`];
  await page.goto('/instellingen/creditcard');
  await page.getByLabel('Creditcard-export (CSV)').setInputFiles({
    name: 'Creditcard_proef.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(regels.join('\n'), 'utf8'),
  });
  await expect(page.getByRole('region', { name: 'Wat de import doet' })).toBeVisible();
}

test.describe('creditcard-export', () => {
  test('toont het voorbeeld van een export zonder fouten, via Instellingen', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/instellingen');
    await page.getByRole('region', { name: 'Creditcard-export' }).getByRole('link', { name: 'Importeer' }).click();
    await expect(page.getByLabel('Creditcard-export (CSV)')).toBeVisible();
    await upload(page, 'VOORBEELD');
    await expect(page.getByRole('region', { name: 'Nieuw' })).toContainText('VOORBEELD A');
    expect(fouten).toEqual([]);
  });

  test('importeert en maakt het ongedaan', async ({ page, isMobile }) => {
    // De demoserver is gedeeld: alleen op desktop, en aan het eind weer zoals het was.
    test.skip(isMobile, 'Alleen op desktop');
    await upload(page, 'E2E PROEF');
    await page.getByRole('button', { name: 'Importeer 2 boekingen' }).click();
    await expect(page.getByText(/2 boekingen geïmporteerd/)).toBeVisible();
    await page.getByRole('button', { name: 'Ongedaan maken' }).click();
    await expect(page.getByText('Teruggedraaid.')).toBeVisible();
    await upload(page, 'E2E PROEF');
    await expect(page.getByRole('button', { name: 'Importeer 2 boekingen' })).toBeEnabled();
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await upload(page, 'TELEFOON');
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van de creditcard-export', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina met een voorbeeld heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await upload(page, 'AXE');
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen creditcard-export', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`creditcard (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await upload(page, 'SCHERM');
      await page.screenshot({
        path: `test-results/schermafbeeldingen/creditcard-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
