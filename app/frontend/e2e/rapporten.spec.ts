import AxeBuilder from '@axe-core/playwright';
import { RapportSchema, TransactieLijstSchema } from '@finos/shared';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function wachtOpRapport(page: Page, kaart = 'Uitgaven per groep'): Promise<void> {
  await expect(page.getByRole('region', { name: kaart, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: kaart, exact: true }).locator('svg path').first()).toBeAttached();
  await page.waitForTimeout(900);
}

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
  );

test.describe('rapporten', () => {
  test('toont uitgaven per groep, zonder fouten, en elke soort laadt', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/rapporten');
    await wachtOpRapport(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Rapporten' })).toBeVisible();
    await page.getByRole('radio', { name: 'Kasstroom' }).click();
    await wachtOpRapport(page, 'Kasstroom');
    await page.getByRole('radio', { name: 'Vermogen' }).click();
    await wachtOpRapport(page, 'Vermogen');
    expect(fouten).toEqual([]);
  });

  test('het totaal is precies wat de transactielijst voor dezelfde periode optelt', async ({ page }) => {
    const r = RapportSchema.parse(await (await page.request.get('/api/rapport?soort=uitgaven&periode=3m')).json());
    const lijst = TransactieLijstSchema.parse(
      await (await page.request.get(`/api/transacties?van=${r.van}&tot=${r.tot}&limit=1`)).json(),
    );
    expect(r.totaal).toBe(lijst.uit);
  });

  test('bewaart een weergave, haalt haar terug en verwijdert haar weer', async ({ page }, testInfo) => {
    // Desktop en telefoon draaien tegelijk tegen dezelfde demoserver: elk een eigen naam.
    const naam = `Browserproef ${testInfo.project.name}`;
    await page.goto('/rapporten?soort=inkomsten&periode=12m');
    await wachtOpRapport(page, 'Inkomsten per groep');
    await page.getByRole('button', { name: 'Weergaven' }).click();
    const paneel = page.getByRole('dialog', { name: 'Bewaarde weergaven' });
    await paneel.getByLabel('Bewaar wat je nu ziet als').fill(naam);
    await paneel.getByRole('button', { name: 'Bewaar' }).click();
    await expect(paneel.getByRole('button', { name: naam, exact: true })).toBeVisible();
    await page.goto('/rapporten');
    await wachtOpRapport(page);
    await page.getByRole('button', { name: 'Weergaven' }).click();
    await page
      .getByRole('dialog', { name: 'Bewaarde weergaven' })
      .getByRole('button', { name: naam, exact: true })
      .click();
    await expect(page).toHaveURL(/soort=inkomsten/);
    await expect(page.getByRole('region', { name: 'Inkomsten per groep' })).toBeVisible();
    await page.getByRole('button', { name: 'Weergaven' }).click();
    await page.getByRole('button', { name: `Verwijder weergave ${naam}` }).click();
    await expect(page.getByRole('button', { name: naam, exact: true })).toHaveCount(0);
  });

  test('downloadt het rapport als CSV', async ({ page }) => {
    await page.goto('/rapporten?periode=3m');
    await wachtOpRapport(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'CSV downloaden' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^rapport-uitgaven-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/rapporten');
    await wachtOpRapport(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van rapporten', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Rapporten heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/rapporten?groepeer=winkel');
      await wachtOpRapport(page, 'Uitgaven per tegenpartij');
      expect(await axe(page)).toEqual([]);
      await page.getByRole('button', { name: /^Periode/ }).click();
      // Wacht tot het paneel helemaal staat: tijdens het invagen meet axe een te laag contrast.
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400);
      expect(await axe(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Weergaven' }).click();
      await expect(page.getByRole('dialog', { name: 'Bewaarde weergaven' })).toBeVisible();
      // Wacht tot de pop-in-animatie klaar is: tijdens het infaden meet axe een te laag contrast.
      await page.waitForTimeout(300);
      expect(await axe(page)).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen rapporten', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`rapporten (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/rapporten');
      await wachtOpRapport(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/rapporten-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
