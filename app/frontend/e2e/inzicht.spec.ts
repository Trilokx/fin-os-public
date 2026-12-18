import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpInzicht(page: Page) {
  await expect(page.getByRole('heading', { name: 'Inzicht', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Per groep' })).toBeVisible();
}

test.describe('inzicht', () => {
  test('toont de groepen en klapt er een open, zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/inzicht');
    await wachtOpInzicht(page);
    const eerste = page
      .getByRole('table', { name: /Uitgaven per groep/ })
      .getByRole('button')
      .first();
    await eerste.click();
    await expect(eerste).toHaveAttribute('aria-expanded', 'true');
    expect(fouten).toEqual([]);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/inzicht');
    await wachtOpInzicht(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van inzicht', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Inzicht heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/inzicht');
      await wachtOpInzicht(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen inzicht', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`inzicht (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/inzicht');
      await wachtOpInzicht(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/inzicht-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
