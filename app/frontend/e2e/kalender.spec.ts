import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpKalender(page: Page) {
  await expect(page.getByRole('heading', { name: 'Kalender', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vorige maand' })).toBeVisible();
}

test.describe('kalender', () => {
  test('toont de maand en bladert terug, zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/kalender');
    await wachtOpKalender(page);
    await page.getByRole('button', { name: 'Vorige maand' }).click();
    await expect(page.getByRole('button', { name: 'Deze maand' })).toBeEnabled();
    expect(fouten).toEqual([]);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/kalender');
    await wachtOpKalender(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van kalender', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Kalender heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/kalender');
      await wachtOpKalender(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen kalender', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`kalender (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/kalender');
      await wachtOpKalender(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/kalender-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
