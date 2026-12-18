import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpRegels(page: Page) {
  await expect(page.getByRole('region', { name: /regels$/ })).toBeVisible();
  await expect(page.getByText(/albert heijn\|jumbo/).first()).toBeVisible();
}

test.describe('regels', () => {
  test('toont de regels van de demo zonder fouten, ook via Instellingen', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/instellingen');
    await page.getByRole('region', { name: 'Regels' }).getByRole('link', { name: 'Bekijk' }).click();
    await wachtOpRegels(page);
    await expect(page.getByText('Raakt geen bestaande transacties')).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('past een regel aan en verwijdert er een, en maakt beide ongedaan', async ({ page, isMobile }) => {
    // De demoserver is gedeeld: alleen op desktop.
    test.skip(isMobile, 'Alleen op desktop');
    await page.goto('/instellingen/regels');
    await wachtOpRegels(page);
    await page.getByRole('button', { name: /Pas regel aan: .*albert heijn\|jumbo/ }).click();
    const venster = page.getByRole('dialog', { name: 'Regel aanpassen' });
    await venster.getByRole('textbox', { name: 'Patroon' }).fill('albert heijn|jumbo|lidl');
    await expect(venster.getByText(/^Raakt \d+ bestaande transacties$/)).toBeVisible();
    await venster.getByRole('button', { name: 'Bewaar in Actual' }).click();
    await expect(venster).toBeHidden();
    await expect(page.getByText(/albert heijn\|jumbo\|lidl/)).toBeVisible();
    await page.getByRole('button', { name: 'Ongedaan maken' }).click();
    await expect(page.getByText('Teruggedraaid.')).toBeVisible();
    await expect(page.getByText(/albert heijn\|jumbo\|lidl/)).toHaveCount(0);

    await page.getByRole('button', { name: /Verwijder regel: .*oude sportschool/ }).click();
    await page
      .getByRole('dialog', { name: 'Regel verwijderen?' })
      .getByRole('button', { name: 'Verwijder uit Actual' })
      .click();
    await expect(page.getByText(/oude sportschool/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Ongedaan maken' }).click();
    await expect(page.getByText(/oude sportschool/)).toBeVisible();
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/instellingen/regels');
    await wachtOpRegels(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van regels', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Regels en het venster Aanpassen hebben geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen/regels');
      await wachtOpRegels(page);
      expect(await axe(page)).toEqual([]);
      await page.getByRole('button', { name: /Pas regel aan: .*albert heijn\|jumbo/ }).click();
      await expect(page.getByRole('dialog', { name: 'Regel aanpassen' }).getByText(/^Raakt/)).toBeVisible();
      await page.waitForTimeout(300);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen regels', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`regels (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen/regels');
      await wachtOpRegels(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/regels-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
