import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

async function wachtOpDoelen(page: Page) {
  await expect(page.getByRole('heading', { level: 2, name: /^Buffer/ })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Voortgang Buffer' })).toBeVisible();
}

test.describe('doelen', () => {
  test('toont de demo-doelen met voortgang zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/doelen');
    await wachtOpDoelen(page);
    for (const naam of ['Reizen', 'Freo lening', 'Nieuwe laptop']) {
      await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^${naam}`) })).toBeVisible();
    }
    expect(fouten).toEqual([]);
  });

  test('voegt een doel toe en verwijdert het weer', async ({ page, isMobile }) => {
    // De demoserver is gedeeld: alleen op desktop, zodat de telefoon tegelijk een vaste lijst ziet.
    test.skip(isMobile, 'Alleen op desktop');
    await page.goto('/doelen');
    await wachtOpDoelen(page);
    await page.getByRole('button', { name: 'Doel toevoegen' }).click();
    const venster = page.getByRole('dialog', { name: 'Doel toevoegen' });
    await venster.getByLabel('Naam').fill('Nieuwe fiets');
    await venster.getByLabel('Rekening').selectOption({ label: 'Transport (sparen)' });
    await venster.getByLabel('Doelbedrag in euro').fill('1500');
    await venster.getByRole('button', { name: 'Voeg toe' }).click();
    await expect(venster).toBeHidden();
    await expect(page.getByRole('heading', { level: 2, name: /^Nieuwe fiets/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Doel toevoegen' })).toBeFocused();

    await page.getByRole('button', { name: 'Wijzig Nieuwe fiets' }).click();
    const wijzig = page.getByRole('dialog', { name: 'Nieuwe fiets wijzigen' });
    await wijzig.getByRole('button', { name: 'Verwijder doel' }).click();
    await wijzig.getByRole('button', { name: 'Ja, verwijder' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /^Nieuwe fiets/ })).toHaveCount(0);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/doelen');
    await wachtOpDoelen(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van doelen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Doelen heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/doelen');
      await wachtOpDoelen(page);
      expect(await axe(page)).toEqual([]);
    });

    test(`het venster Doel toevoegen heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/doelen');
      await wachtOpDoelen(page);
      await page.getByRole('button', { name: 'Doel toevoegen' }).click();
      await expect(page.getByRole('dialog', { name: 'Doel toevoegen' })).toBeVisible();
      await page.waitForTimeout(300);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen doelen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`doelen (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/doelen');
      await wachtOpDoelen(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/doelen-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
