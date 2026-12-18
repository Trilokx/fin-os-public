import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpInstellingen(page: Page) {
  await expect(page.getByRole('region', { name: 'Datagezondheid' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gegevens', exact: true })).toBeVisible();
}

test.describe('instellingen', () => {
  test('toont de datagezondheid van de demo zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/instellingen');
    await wachtOpInstellingen(page);
    await expect(page.getByRole('region', { name: 'De app zelf' })).toContainText('Wijzigingslog');
    await expect(page.getByRole('region', { name: 'Bankkoppelingen' }).getByText(/^ING/)).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/instellingen');
    await wachtOpInstellingen(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van instellingen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Instellingen heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen');
      await wachtOpInstellingen(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen instellingen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`instellingen (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen');
      await wachtOpInstellingen(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/instellingen-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
