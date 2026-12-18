import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpTerugkerend(page: Page) {
  await expect(page.getByRole('region', { name: 'Vaste lasten en inkomsten', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Netflix', exact: true })).toBeVisible();
}

test.describe('terugkerend', () => {
  test('toont de herkende vaste lasten en de komende betalingen zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/terugkerend');
    await wachtOpTerugkerend(page);
    for (const naam of ['Verhuurder', 'Eneco', 'Spotify']) {
      await expect(page.getByRole('link', { name: naam, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('region', { name: 'Komende 30 dagen' }).getByRole('listitem').first()).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('negeert een reeks en zet haar terug', async ({ page, isMobile }) => {
    // De demoserver is gedeeld: alleen op desktop, zodat de telefoon tegelijk een vaste lijst ziet.
    test.skip(isMobile, 'Alleen op desktop');
    await page.goto('/terugkerend');
    await wachtOpTerugkerend(page);
    await page.getByRole('button', { name: 'Negeer GitHub' }).click();
    await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /genegeerde reeks/ }).click();
    await page.getByRole('button', { name: 'Toch tonen' }).click();
    await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toBeVisible();
  });

  test('zet een bevestigde reeks in Actual en maakt dat ongedaan', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Alleen op desktop');
    await page.goto('/terugkerend');
    await wachtOpTerugkerend(page);
    await page.getByRole('button', { name: 'Bevestig Eneco' }).click();
    await page.getByRole('button', { name: 'Zet Eneco in Actual' }).click();
    await expect(page.getByText(/"Eneco" staat nu als terugkerende post in Actual/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zet Eneco in Actual' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ongedaan maken' }).click();
    await expect(page.getByText('Teruggedraaid.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zet Eneco in Actual' })).toBeVisible();
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/terugkerend');
    await wachtOpTerugkerend(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van terugkerend', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Terugkerend heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/terugkerend');
      await wachtOpTerugkerend(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen terugkerend', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`terugkerend (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/terugkerend');
      await wachtOpTerugkerend(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/terugkerend-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
