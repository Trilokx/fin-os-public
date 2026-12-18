import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

/** De demoserver is gedeeld met de indeeltests: de lijst kan intussen korter zijn, dus wacht op de lijst óf op "alles ingedeeld". */
async function wachtOpNakijken(page: Page) {
  await expect(page.getByRole('heading', { name: 'Nakijken', level: 1 })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Te beoordelen transacties' }).or(page.getByText('Alles is ingedeeld')),
  ).toBeVisible();
}

test.describe('nakijken', () => {
  test('toont wat nog een categorie nodig heeft, zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/nakijken');
    await wachtOpNakijken(page);
    await page.getByRole('radio', { name: 'Alles' }).click();
    await expect(page.getByText(/Alle jaren|Alles is ingedeeld/).first()).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/nakijken');
    await wachtOpNakijken(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van nakijken', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Nakijken heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/nakijken');
      await wachtOpNakijken(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen nakijken', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`nakijken (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/nakijken');
      await wachtOpNakijken(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/nakijken-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
