import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpIndeling(page: Page) {
  await expect(page.getByRole('region', { name: 'Spaarpotten' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Rol van Hoofdrekening' })).toBeVisible();
}

test.describe('rekeningen indelen', () => {
  test('toont de indeling van de demo zonder fouten, via Instellingen', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/instellingen');
    await page.getByRole('region', { name: 'Rekeningen indelen' }).getByRole('link', { name: 'Bekijk' }).click();
    await wachtOpIndeling(page);
    await expect(page.getByRole('region', { name: 'Verborgen' }).getByText('PayPal', { exact: true })).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('wisselt de volgorde van twee betaalrekeningen en zet haar terug', async ({ page, isMobile }) => {
    // De demoserver is gedeeld: alleen op desktop, en aan het eind weer zoals het was.
    test.skip(isMobile, 'Alleen op desktop');
    await page.goto('/instellingen/rekeningen');
    await wachtOpIndeling(page);
    await page.getByRole('button', { name: 'Betaalrekening omhoog' }).click();
    await page.getByRole('button', { name: 'Bewaar indeling' }).click();
    await expect(page.getByText(/Indeling bewaard/)).toBeVisible();
    await page.goto('/rekeningen');
    const betalen = page.getByRole('region', { name: 'Betalen' });
    await expect(betalen.getByRole('link').first()).toContainText('Betaalrekening');
    await page.goto('/instellingen/rekeningen');
    await wachtOpIndeling(page);
    await page.getByRole('button', { name: 'Hoofdrekening omhoog' }).click();
    await page.getByRole('button', { name: 'Bewaar indeling' }).click();
    await expect(page.getByText(/Indeling bewaard/)).toBeVisible();
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/instellingen/rekeningen');
    await wachtOpIndeling(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van rekeningen indelen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Rekeningen indelen heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen/rekeningen');
      await wachtOpIndeling(page);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen rekeningen indelen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`indeling (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/instellingen/rekeningen');
      await wachtOpIndeling(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/indeling-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
