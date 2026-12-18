import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpCategorieen(page: Page) {
  await expect(page.getByRole('region', { name: 'Wat er verandert' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sparen & vermogen' })).toBeVisible();
}

test.describe('categorieën', () => {
  test('toont het voorstel zonder fouten, via Instellingen; de demo past er niet op', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/instellingen');
    await page.getByRole('region', { name: 'Categorieën' }).getByRole('link', { name: 'Bekijk' }).click();
    await wachtOpCategorieen(page);
    await expect(page.getByRole('alert')).toContainText('past niet');
    expect(fouten).toEqual([]);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/instellingen/categorieen');
    await wachtOpCategorieen(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van categorieën', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Categorieën heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen/categorieen');
      await wachtOpCategorieen(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});
