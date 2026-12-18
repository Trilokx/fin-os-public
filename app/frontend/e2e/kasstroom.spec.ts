import AxeBuilder from '@axe-core/playwright';
import { KasstroomSchema, TransactieLijstSchema } from '@finos/shared';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Wacht tot Kasstroom er staat: de cijfers, de staven en de sankey (grafieken laden apart). */
async function wachtOpKasstroom(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'Hele bereik' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Binnen en uit' }).locator('svg path').first()).toBeAttached();
  const sankey = page.getByRole('region', { name: 'Van inkomen naar bestemming' });
  await expect(sankey.locator('svg path').first()).toBeAttached();
  // De sankey zet de namen van de bestemmingen pas na de animatie neer.
  await expect(sankey.getByText('Over', { exact: true })).toBeAttached();
  await page.waitForTimeout(1200);
}

test.describe('kasstroom', () => {
  test('toont binnen en uit, de sankey en de verdeling zonder fouten', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/kasstroom');
    await wachtOpKasstroom(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Kasstroom' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Uitgaven per groep' }).getByRole('button').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Grootste bestemmingen' }).getByRole('link').first()).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('een periode uitlichten en doorklikken geeft in de lijst precies dezelfde uitgaven', async ({ page }) => {
    const k = KasstroomSchema.parse(await (await page.request.get('/api/kasstroom')).json());
    // De pagina rekent het bereik vanaf de klok van de browser, de server vanaf de vaste demodatum.
    // Zonder gelijke klok tonen ze andere perioden en wijst de index naast de tabel.
    await page.clock.setFixedTime(new Date(`${k.vandaag}T12:00:00`));
    await page.goto('/kasstroom');
    await wachtOpKasstroom(page);
    const periode = k.perioden.findLast((p) => p.volledig);
    if (!periode) throw new Error('Geen volledige maand in de fixture');
    const kaart = page.getByRole('region', { name: 'Binnen en uit' });
    await kaart.getByRole('button', { name: 'Toon als tabel' }).click();
    const namen = await kaart.getByRole('table').getByRole('button').allTextContents();
    const index = k.perioden.findIndex((p) => p.sleutel === periode.sleutel);
    await kaart.getByRole('table').getByRole('button').nth(index).click();
    await expect(page.getByRole('region', { name: namen[index]?.replace(' (lopend)', '') ?? '' })).toBeVisible();
    await page.getByRole('link', { name: 'Toon de transacties', exact: true }).click();
    await expect(page).toHaveURL(/\/transacties\?/);
    const lijst = TransactieLijstSchema.parse(
      await (
        await page.request.get(`/api/transacties?van=${periode.van}&tot=${periode.tot}&soort=in&soort=uit&limit=1`)
      ).json(),
    );
    expect({ in: lijst.in, uit: lijst.uit }).toEqual({ in: periode.in, uit: periode.uit });
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/kasstroom');
    await wachtOpKasstroom(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van kasstroom', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de pagina Kasstroom heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/kasstroom');
      await wachtOpKasstroom(page);
      await page.getByRole('region', { name: 'Uitgaven per groep' }).getByRole('button').nth(1).click();
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`,
        ),
      ).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen kasstroom', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`kasstroom (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/kasstroom');
      await wachtOpKasstroom(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/kasstroom-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
