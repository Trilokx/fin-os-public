import AxeBuilder from '@axe-core/playwright';
import { BudgetSchema, DashboardSchema } from '@finos/shared';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

test.describe('budget', () => {
  test('toont het voorstel en de maanden zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/budget');
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await expect(page.getByRole('region', { name: /^Plan voor / })).toBeVisible();
    await page.getByRole('radio', { name: 'Maanden' }).click();
    await expect(page.getByRole('region', { name: 'Begroot en besteed', exact: true })).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('werkelijk besteed per maand is gelijk aan het Dashboard', async ({ page }) => {
    const d = DashboardSchema.parse(await (await page.request.get('/api/dashboard')).json());
    const eerste = d.kasstroom.maanden.at(-3)?.m ?? d.meta.maand;
    const b = BudgetSchema.parse(await (await page.request.get(`/api/budget?van=${eerste}&maanden=3`)).json());
    b.maanden.forEach((m, i) => {
      expect(b.uitgaven[i]?.besteed).toBe(d.kasstroom.maanden.find((x) => x.m === m.maand)?.uit);
    });
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    for (const adres of ['/budget', '/budget?weergave=maanden']) {
      await page.goto(adres);
      await expect(page.getByRole('region', { name: 'Het budget in Actual' })).toBeVisible();
      const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
      expect(breedte.inhoud, adres).toBeLessThanOrEqual(breedte.scherm);
    }
  });
});

test.describe('toegankelijkheid van budget', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Budget heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/budget');
      await expect(page.getByRole('region', { name: /^Plan voor / })).toBeVisible();
      expect(await axe(page)).toEqual([]);
      await page.goto('/budget?weergave=maanden&aantal=3');
      await expect(page.getByRole('region', { name: 'Begroot en besteed', exact: true })).toBeVisible();
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen budget', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`budget (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      for (const [naam, adres] of [
        ['voorstel', '/budget'],
        ['maanden', '/budget?weergave=maanden&aantal=3'],
      ] as const) {
        await page.goto(adres);
        await expect(page.getByRole('region', { name: 'Het budget in Actual' })).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({
          path: `test-results/schermafbeeldingen/budget-${naam}-${testInfo.project.name}-${thema}.png`,
          fullPage: true,
        });
      }
    });
  }
});
