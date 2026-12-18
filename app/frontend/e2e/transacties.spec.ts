import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { volgFouten } from './hulp';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const lijst = (page: Page) => page.getByRole('list', { name: 'Transacties' });

/** Wacht tot de lijst er staat met echte rijen. */
async function wachtOpLijst(page: Page): Promise<void> {
  await expect(lijst(page)).toBeVisible();
  await expect(lijst(page).getByRole('listitem').first()).toBeVisible();
  await page.waitForTimeout(300);
}

test.describe('transacties', () => {
  test('toont de transacties per dag, de nieuwste eerst, met de gegevens die de app kent', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Transacties' })).toBeVisible();
    await expect(page.getByText('Gisteren')).toBeVisible();
    await expect(page.getByText('Bakkerij De Graaf').first()).toBeVisible();
    await expect(page.getByText('Overboeking naar Creditcard').first()).toBeVisible();
    await expect(page.getByText(/Nog niet ingedeeld/)).toBeVisible();
    await expect(page.getByText(/1 transactie staat gepland voor later/)).toBeVisible();
    expect(fouten).toEqual([]);
  });

  test('laadt de hele geschiedenis tijdens het scrollen, tot de oudste transactie', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/transacties');
    await wachtOpLijst(page);
    const totaal = Number(
      (
        await page
          .getByText(/^[\d.]+ transacties$/)
          .first()
          .innerText()
      ).replace(/\D/g, ''),
    );
    expect(totaal).toBeGreaterThan(300);
    // Alleen wat in beeld is staat in de DOM.
    const zichtbaar = await lijst(page).getByRole('listitem').count();
    expect(zichtbaar).toBeLessThan(80);
    // Scroll tot de eerste maand van de geschiedenis in beeld komt (26 maanden terug, augustus 2024).
    await expect(async () => {
      await page.keyboard.press('End');
      await page.waitForTimeout(200);
      await expect(page.getByText(/augustus 2024$/).first()).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 30_000 });
    expect(fouten).toEqual([]);
  });

  test('zoekt op naam en zet de zoekterm in het adres', async ({ page }) => {
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await page.getByRole('searchbox', { name: 'Zoeken in transacties' }).fill('netflix');
    await expect(page).toHaveURL(/q=netflix/);
    await expect(page.getByText(/transacties bij dit filter/)).toBeVisible();
    const rijen = lijst(page).getByRole('listitem');
    await expect(rijen.first()).toBeVisible();
    for (const naam of await rijen.locator('[data-rij]').allInnerTexts()) expect(naam).toContain('Netflix');
    // Terug naar alles.
    await page.getByRole('button', { name: 'Wis alle filters' }).click();
    await expect(page).not.toHaveURL(/q=/);
  });

  test('filtert op zonder categorie via de chip Type', async ({ page }) => {
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await page.getByRole('button', { name: 'Type' }).click();
    await page.getByRole('checkbox', { name: 'Zonder categorie' }).check();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Type: Zonder categorie' })).toBeVisible();
    await expect(page.getByText('3 transacties bij dit filter')).toBeVisible();
  });

  test('filtert op periode en toont wat die maand binnenkwam en uitging', async ({ page }) => {
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await page.getByRole('button', { name: 'Periode' }).click();
    await page.getByRole('button', { name: 'Vorige maand' }).click();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/van=2026-08-01&tot=2026-08-31/);
    await expect(page.getByRole('button', { name: 'Periode: Vorige maand' })).toBeVisible();
    await expect(page.getByText(/^Binnen/)).toBeVisible();
  });

  test('opent het detailpaneel met een klik, houdt dat in het adres en sluit met Escape', async ({ page }) => {
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await lijst(page).locator('[data-rij]').first().click();
    const paneel = page.getByRole('dialog');
    await expect(paneel).toBeVisible();
    await expect(page).toHaveURL(/open=/);
    await expect(paneel.getByText(/Telt mee|Nog geen categorie|Geld tussen/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(paneel).toBeHidden();
    await expect(page).not.toHaveURL(/open=/);
  });

  test('opent het paneel direct vanuit een adres en sluit het met de terugknop', async ({ page }) => {
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await lijst(page).locator('[data-rij]').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const adres = page.url();
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.goto(adres);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('is met het toetsenbord te bedienen: / zoekt, j en k lopen door de lijst, Enter opent', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Toetsenbordbediening is voor een toetsenbord');
    await page.goto('/transacties');
    await wachtOpLijst(page);
    await page.keyboard.press('/');
    await expect(page.getByRole('searchbox', { name: 'Zoeken in transacties' })).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('j');
    const eerste = lijst(page).locator('[data-rij]').first();
    await expect(eerste).toBeFocused();
    await page.keyboard.press('j');
    await expect(lijst(page).locator('[data-rij]').nth(1)).toBeFocused();
    await page.keyboard.press('k');
    await expect(eerste).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('toont een duidelijke melding als de server niet antwoordt, en herstelt met opnieuw proberen', async ({
    page,
  }) => {
    let stuk = true;
    await page.route('**/api/transacties?**', (route) => {
      if (stuk) return route.fulfill({ status: 503, json: { fout: 'Nog aan het laden' } });
      return route.continue();
    });
    await page.goto('/transacties');
    await expect(page.getByText('De transacties konden niet worden geladen')).toBeVisible();
    stuk = false;
    await page.getByRole('button', { name: 'Opnieuw proberen' }).click();
    await wachtOpLijst(page);
  });

  test('past op een telefoon zonder zijwaarts scrollen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/transacties');
    await wachtOpLijst(page);
    const breedte = await page.evaluate(() => ({ inhoud: document.documentElement.scrollWidth, scherm: innerWidth }));
    expect(breedte.inhoud).toBeLessThanOrEqual(breedte.scherm);
  });
});

test.describe('toegankelijkheid van transacties', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`de lijst heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/transacties');
      await wachtOpLijst(page);
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
        ),
      ).toEqual([]);
    });

    test(`het detailpaneel heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/transacties');
      await wachtOpLijst(page);
      await lijst(page).locator('[data-rij]').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400);
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
        ),
      ).toEqual([]);
    });

    test(`een geopend filter heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/transacties');
      await wachtOpLijst(page);
      await page.getByRole('button', { name: 'Categorie', exact: true }).click();
      await expect(page.getByRole('searchbox', { name: 'Zoek categorieën' })).toBeVisible();
      await page.waitForTimeout(300);
      const resultaat = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
        ),
      ).toEqual([]);
    });
  }
});

test.describe('schermafbeeldingen transacties', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`transacties (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/transacties');
      await wachtOpLijst(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/transacties-${testInfo.project.name}-${thema}.png`,
      });
      await lijst(page).locator('[data-rij]').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/transactie-detail-${testInfo.project.name}-${thema}.png`,
      });
    });
  }
});
