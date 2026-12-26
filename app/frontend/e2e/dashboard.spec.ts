import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { volgFouten, wachtOpDashboard } from './hulp';

test.describe('dashboard', () => {
  test('laadt zonder fouten en toont alle kaarten met grafieken', async ({ page }) => {
    const fouten = volgFouten(page);
    await page.goto('/');
    await wachtOpDashboard(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Demo');
    for (const naam of ['Op je rekeningen', 'Nettovermogen', 'September tot nu toe', 'Kasstroom', 'Aandacht']) {
      await expect(page.getByRole('region', { name: naam })).toBeVisible();
    }
    expect(fouten).toEqual([]);
  });

  test('toont bedragen in het Nederlandse formaat', async ({ page }) => {
    await page.goto('/');
    await wachtOpDashboard(page);
    const vermogen = page.getByRole('region', { name: 'Nettovermogen' });
    // Het scherm splitst euro's en centen; schermlezers krijgen het hele bedrag.
    await expect(vermogen.locator('.sr-only').first()).toHaveText(/^[−€ ]*[\d.]+,\d{2}$/);
  });

  test('wisselt van periode', async ({ page }) => {
    await page.goto('/');
    await wachtOpDashboard(page);
    const kaart = page.getByRole('region', { name: 'Op je rekeningen' });
    await kaart.getByRole('radio', { name: '1 maand' }).click();
    await expect(kaart.getByRole('radio', { name: '1 maand' })).toBeChecked();
    await expect(kaart.getByText(/sinds \d+ \w+/)).toBeVisible();
  });

  test('toont een grafiek ook als tabel', async ({ page }) => {
    await page.goto('/');
    await wachtOpDashboard(page);
    const kaart = page.getByRole('region', { name: 'Kasstroom' });
    await kaart.getByRole('button', { name: 'Toon als tabel' }).click();
    await expect(kaart.getByRole('table')).toBeVisible();
    await expect(kaart.getByRole('columnheader', { name: 'Binnen' })).toBeVisible();
  });

  test('verbergt bedragen en toont ze weer', async ({ page }) => {
    await page.goto('/');
    await wachtOpDashboard(page);
    const knop = page.getByRole('button', { name: 'Bedragen verbergen' });
    await knop.click();
    await expect(knop).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-privacy', 'aan');
    // Blijft ook na herladen zo.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-privacy', 'aan');
    await page.getByRole('button', { name: 'Bedragen verbergen' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-privacy', 'aan');
  });

  test('wisselt van thema en onthoudt dat', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Schakel naar donker thema' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('volgt het systeemthema zolang je niets koos', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('navigatie en zoekbalk', () => {
  test('opent de zoekbalk met Ctrl K en gaat naar een pagina', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Sneltoetsen zijn voor een toetsenbord');
    await page.goto('/');
    await wachtOpDashboard(page);
    await page.keyboard.press('Control+k');
    const dialoog = page.getByRole('dialog', { name: 'Zoeken en acties' });
    await expect(dialoog).toBeVisible();
    await page.keyboard.type('doelen');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/doelen$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Doelen' })).toBeVisible();
    await expect(dialoog).toBeHidden();
  });

  test('gaat via het menu naar een andere pagina, en terug', async ({ page, isMobile }) => {
    await page.goto('/');
    await wachtOpDashboard(page);
    if (isMobile) {
      await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Budget' }).click();
    } else {
      await page.getByRole('navigation', { name: 'Plannen' }).getByRole('link', { name: 'Budget' }).click();
    }
    await expect(page).toHaveURL(/\/budget$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await wachtOpDashboard(page);
  });

  test('ondersteunt een link naar een pagina die niet bestaat', async ({ page }) => {
    await page.goto('/bestaat-niet');
    await expect(page.getByText('Deze pagina bestaat niet')).toBeVisible();
  });

  test('op een telefoon staat het menu onderaan met "Meer"', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Alleen op een telefoon');
    await page.goto('/');
    await wachtOpDashboard(page);
    const balk = page.getByRole('navigation', { name: 'Hoofdmenu' });
    await expect(balk).toBeVisible();
    await balk.getByRole('button', { name: 'Meer' }).click();
    await expect(page.getByRole('menuitem', { name: 'Doelen' })).toBeVisible();
  });
});

test.describe('storingen', () => {
  test('toont een duidelijke melding als de server niet antwoordt, en herstelt vanzelf', async ({ page, isMobile }) => {
    let stuk = true;
    await page.route('**/api/dashboard', (route) => {
      if (stuk) return route.fulfill({ status: 503, json: { fout: 'Nog aan het laden' } });
      return route.continue();
    });
    await page.goto('/');
    await expect(page.getByText('De cijfers konden niet worden geladen')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Nog aan het laden');
    // De stand-van-zaken-knop zit in de zijbalk; op een telefoon staat de status achter de belknop.
    if (!isMobile) await expect(page.getByRole('button', { name: /Geen verbinding|Laden/ })).toBeVisible();
    stuk = false;
    await page.getByRole('button', { name: 'Opnieuw proberen' }).click();
    await wachtOpDashboard(page);
  });

  test('legt uit wat er misging in plaats van een leeg scherm als de app zelf niet laadt', async ({ page }) => {
    // Zo zag een misgelopen uitrol eruit: de scripts komen binnen als HTML en de pagina blijft leeg.
    await page.route('**/assets/*.js', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }),
    );
    await page.goto('/');
    await expect(page.locator('#laden')).toContainText('De app kon niet worden geladen', { timeout: 20_000 });
    await expect(page.locator('#laden')).toContainText('mac/finos.sh bouw');
  });

  test('toont geen half scherm bij een antwoord dat niet klopt', async ({ page }) => {
    await page.route('**/api/dashboard', (route) => route.fulfill({ status: 200, json: { meta: 'kapot' } }));
    await page.goto('/');
    await expect(page.getByText('klopt niet met wat de app verwacht')).toBeVisible();
  });
});

test.describe('toegankelijkheid', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`het dashboard heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/');
      await wachtOpDashboard(page);
      const resultaat = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
        ),
      ).toEqual([]);
    });

    test(`de zoekbalk heeft geen WCAG AA-problemen (${thema})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/');
      await wachtOpDashboard(page);
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('dialog', { name: 'Zoeken en acties' })).toBeVisible();
      // Wacht tot de pop-in-animatie klaar is: tijdens het infaden meet axe een te laag contrast.
      await page.waitForTimeout(250);
      const resultaat = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        resultaat.violations.map(
          (v) =>
            `${v.id}: ${v.help} (${v.nodes.length}x) ${v.nodes[0]?.html.slice(0, 120)} ${v.nodes[0]?.any[0]?.message ?? ''}`,
        ),
      ).toEqual([]);
    });
  }

  test('het menu is met het toetsenbord te bedienen en toont de focus', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Toetsenbordbediening is voor een toetsenbord');
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Ga naar de inhoud' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Fin OS, naar het dashboard' })).toBeFocused();
    const uitlijning = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
    expect(uitlijning).toBe('solid');
  });
});

test.describe('schermafbeeldingen', () => {
  for (const thema of ['light', 'dark'] as const) {
    test(`dashboard (${thema})`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: thema });
      await page.goto('/');
      await wachtOpDashboard(page);
      await page.screenshot({
        path: `test-results/schermafbeeldingen/dashboard-${testInfo.project.name}-${thema}.png`,
        fullPage: true,
      });
    });
  }
});
