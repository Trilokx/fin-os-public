import AxeBuilder from '@axe-core/playwright';
import {
  OptiesSchema,
  RekeningDetailSchema,
  RekeningenSchema,
  TransactieLijstSchema,
  TransactieSchema,
} from '@finos/shared';
import { expect, type Page, test } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
test.describe.configure({ mode: 'serial' });

async function openLijst(page: Page, zoek = 'Jumbo') {
  const antwoord = await page.request.get(`/api/transacties?q=${encodeURIComponent(zoek)}`);
  expect(antwoord.ok()).toBe(true);
  const rijen = TransactieLijstSchema.parse(await antwoord.json()).rijen.filter((t) => t.indeelbaar);
  expect(rijen.length).toBeGreaterThan(0);
  await page.goto(`/transacties?q=${encodeURIComponent(zoek)}`);
  await expect(page.locator(`[data-id="${rijen[0]?.id}"]`)).toBeVisible();
  return rijen;
}

async function andereCategorie(page: Page, oude: Array<string | null>) {
  const antwoord = await page.request.get('/api/opties');
  const categorie = OptiesSchema.parse(await antwoord.json()).categorieen.find(
    (c) => !c.verborgen && c.telt === 'uit' && !oude.includes(c.id),
  );
  if (!categorie) throw new Error('Geen andere uitgavencategorie in de fixture');
  return categorie;
}

async function categorieVan(page: Page, id: string) {
  return TransactieSchema.parse(await (await page.request.get(`/api/transacties/${id}`)).json()).categorieId;
}

async function undo(page: Page) {
  await page.getByRole('button', { name: 'Ongedaan maken', exact: true }).last().click();
  await expect(page.getByText(/^Teruggedraaid[.,]/).last()).toBeVisible();
}

// Ook bij een mislukte UI-check blijven de gedeelde fixturegegevens hersteld.
test.afterEach(async ({ page }) => {
  const antwoord = await page.request.get('/api/wijzigingen?limit=100');
  const { groepen } = (await antwoord.json()) as { groepen: Array<{ id: string; teruggedraaid: string | null }> };
  for (const groep of groepen.filter((g) => g.teruggedraaid === null)) {
    const terug = await page.request.post(`/api/wijzigingen/${groep.id}/terugdraaien`, {
      headers: { Origin: new URL(page.url()).origin },
      data: {},
    });
    expect(terug.ok()).toBe(true);
  }
});

test('deelt één transactie in en herstelt de oorspronkelijke categorie via Ongedaan maken', async ({ page }) => {
  const rijen = await openLijst(page);
  const t = rijen[0];
  if (!t) throw new Error('Transactie ontbreekt');
  const c = await andereCategorie(page, [t.categorieId]);
  await page.locator(`[data-id="${t.id}"] [data-categorie]`).click();
  await page.getByRole('option', { name: c.naam, exact: true }).click();
  await expect(page.getByText(`1 transactie ingedeeld als ${c.naam}`, { exact: true })).toBeVisible();
  await expect.poll(() => categorieVan(page, t.id)).toBe(c.id);
  await undo(page);
  await expect.poll(() => categorieVan(page, t.id)).toBe(t.categorieId);
});

test('draait een wijziging terug via Recente wijzigingen, ook als de melding weg is', async ({ page }) => {
  const rijen = await openLijst(page);
  const t = rijen[0];
  if (!t) throw new Error('Transactie ontbreekt');
  const c = await andereCategorie(page, [t.categorieId]);
  await page.locator(`[data-id="${t.id}"] [data-categorie]`).click();
  await page.getByRole('option', { name: c.naam, exact: true }).click();
  await expect.poll(() => categorieVan(page, t.id)).toBe(c.id);
  await page.getByRole('button', { name: 'Recente wijzigingen', exact: true }).click();
  const paneel = page.getByRole('dialog', { name: 'Recente wijzigingen', exact: true });
  const omschrijving = `${t.naam} naar ${c.naam}`;
  // De nieuwste staat bovenaan en is nog niet teruggedraaid.
  await expect(paneel.getByRole('listitem').first()).toContainText(omschrijving);
  await expect(paneel.getByRole('listitem').first().getByRole('button')).toBeVisible();
  const resultaat = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
  expect(resultaat.violations).toEqual([]);
  await paneel
    .getByRole('button', { name: `${omschrijving} terugdraaien`, exact: true })
    .first()
    .click();
  await expect(page.getByText(/^Teruggedraaid[.,]/).last()).toBeVisible();
  await expect.poll(() => categorieVan(page, t.id)).toBe(t.categorieId);
  await expect(paneel.getByRole('button', { name: `${omschrijving} terugdraaien`, exact: true })).toHaveCount(0);
});

test('markeert een uitgave als eenmalig in het detailpaneel en maakt het ongedaan zonder het paneel te sluiten', async ({
  page,
}) => {
  const t = (await openLijst(page))[0];
  if (!t) throw new Error('Transactie ontbreekt');
  const eenmalig = async () =>
    TransactieSchema.parse(await (await page.request.get(`/api/transacties/${t.id}`)).json()).eenmalig;
  expect(await eenmalig()).toBe(false);
  await page.locator(`[data-id="${t.id}"] [data-rij]`).click();
  const paneel = page.getByRole('dialog');
  const schakelaar = paneel.getByRole('switch', { name: 'Telt niet mee in gemiddelden' });
  await schakelaar.click();
  await expect(page.getByText('1 transactie telt niet mee in gemiddelden', { exact: true })).toBeVisible();
  await expect.poll(eenmalig).toBe(true);
  await expect(schakelaar).toHaveAttribute('aria-checked', 'true');
  const resultaat = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
  expect(resultaat.violations).toEqual([]);
  await undo(page);
  await expect(paneel).toBeVisible();
  await expect.poll(eenmalig).toBe(false);
  await expect(schakelaar).toHaveAttribute('aria-checked', 'false');
});

test('deelt een selectie in één batch in en herstelt beide categorieën', async ({ page }) => {
  const rijen = (await openLijst(page)).slice(0, 2);
  expect(rijen).toHaveLength(2);
  const c = await andereCategorie(
    page,
    rijen.map((t) => t.categorieId),
  );
  for (const t of rijen) await page.locator(`[data-id="${t.id}"]`).getByRole('checkbox').check();
  await expect(page.getByText('2 transacties geselecteerd')).toBeVisible();
  await page.getByRole('button', { name: 'Categorie kiezen', exact: true }).click();
  await page.getByRole('option', { name: c.naam, exact: true }).click();
  await expect(page.getByText(`2 transacties ingedeeld als ${c.naam}`, { exact: true })).toBeVisible();
  for (const t of rijen) await expect.poll(() => categorieVan(page, t.id)).toBe(c.id);
  await expect(page.getByText('2 transacties geselecteerd')).toBeHidden();
  await undo(page);
  for (const t of rijen) await expect.poll(() => categorieVan(page, t.id)).toBe(t.categorieId);
});

test('maakt vanuit een transactie een regel, deelt bestaande transacties in en draait beide terug', async ({
  page,
}) => {
  const t = (await openLijst(page, 'Bakkerij De Graaf'))[0];
  if (!t) throw new Error('Transactie ontbreekt');
  const c = await andereCategorie(page, [t.categorieId]);
  await page.locator(`[data-id="${t.id}"] [data-rij]`).click();
  await page.getByRole('button', { name: /Ook voor toekomstige betalingen/ }).click();
  const dialoog = page.getByRole('dialog', { name: 'Regel maken', exact: true });
  await expect(dialoog.getByLabel('Als de omschrijving van de bank dit bevat')).toHaveValue(t.sleutel ?? '');
  await dialoog.getByRole('button', { name: t.categorie ?? 'Kies een categorie', exact: true }).click();
  await page.getByRole('option', { name: c.naam, exact: true }).click();
  const maken = dialoog.getByRole('button', { name: /^Maak regel en deel/ });
  await expect(maken).toBeEnabled();
  await maken.click();
  await expect(dialoog).toBeHidden();
  await expect.poll(() => categorieVan(page, t.id)).toBe(c.id);
  await page.getByRole('button', { name: 'Sluiten', exact: true }).click();
  await undo(page);
  await expect.poll(() => categorieVan(page, t.id)).toBe(t.categorieId);
  const voorbeeld = await page.request.post('/api/regels/voorbeeld', {
    headers: { Origin: new URL(page.url()).origin },
    data: { tekst: t.sleutel, categorie: c.id },
  });
  expect((await voorbeeld.json()).bestaandeRegel).toBeNull();
});

test('beheert een handmatige rekening en herstelt sluiten, stand, naam en toevoegen', async ({ page }) => {
  const begin = RekeningenSchema.parse(await (await page.request.get('/api/rekeningen')).json());
  await page.goto('/rekeningen');
  await page.getByRole('button', { name: 'Rekening toevoegen', exact: true }).click();
  let dialoog = page.getByRole('dialog', { name: 'Rekening toevoegen', exact: true });
  await dialoog.getByLabel('Naam', { exact: true }).fill('Browserproef');
  await dialoog.getByLabel('Buiten budget', { exact: true }).check();
  await dialoog.getByLabel('Beginsaldo in euro').fill('-125,50');
  const aangemaakt = page.waitForResponse(
    (r) => r.url().endsWith('/api/rekeningen') && r.request().method() === 'POST',
  );
  await dialoog.getByRole('button', { name: 'Rekening toevoegen', exact: true }).click();
  const { rekeningId, groep: toevoegen } = (await (await aangemaakt).json()) as { rekeningId: string; groep: string };
  await expect(dialoog).toBeHidden();
  await page.goto(`/rekeningen/${rekeningId}`);
  const lezen = async () =>
    RekeningDetailSchema.parse(await (await page.request.get(`/api/rekeningen/${rekeningId}`)).json()).rekening;
  await expect.poll(async () => (await lezen()).saldo).toBe(-12_550);

  await page.getByRole('button', { name: 'Naam wijzigen', exact: true }).click();
  dialoog = page.getByRole('dialog', { name: 'Naam wijzigen', exact: true });
  await dialoog.getByLabel('Naam', { exact: true }).fill('Browserproef gewijzigd');
  const hernoemd = page.waitForResponse((r) => r.url().endsWith('/naam') && r.request().method() === 'PATCH');
  await dialoog.getByRole('button', { name: 'Naam wijzigen', exact: true }).click();
  const { groep: naam } = await (await hernoemd).json();
  await expect.poll(async () => (await lezen()).naam).toBe('Browserproef gewijzigd');
  await page.getByRole('button', { name: 'Stand bijwerken', exact: true }).click();
  dialoog = page.getByRole('dialog', { name: 'Stand bijwerken', exact: true });
  await dialoog.getByLabel('Nieuwe stand in euro').fill('0');
  const bijgewerkt = page.waitForResponse((r) => r.url().endsWith('/stand') && r.request().method() === 'POST');
  await dialoog.getByRole('button', { name: 'Stand bijwerken', exact: true }).click();
  const { groep: stand } = await (await bijgewerkt).json();
  await expect.poll(async () => (await lezen()).saldo).toBe(0);

  await page.getByRole('button', { name: 'Rekening sluiten', exact: true }).click();
  dialoog = page.getByRole('dialog', { name: 'Rekening sluiten', exact: true });
  await expect(dialoog.getByText(/Browserproef gewijzigd/)).toBeVisible();
  await dialoog.getByRole('button', { name: 'Rekening sluiten', exact: true }).click();
  await expect(page).toHaveURL(/\/rekeningen$/);
  await undo(page);
  await expect.poll(async () => (await lezen()).saldo).toBe(0);
  // De toast toont steeds de laatste actie; oudere herstelacties volgen dezelfde API.
  for (const groep of [stand, naam, toevoegen]) {
    const antwoord = await page.request.post(`/api/wijzigingen/${groep}/terugdraaien`, {
      headers: { Origin: new URL(page.url()).origin },
      data: {},
    });
    expect(antwoord.ok()).toBe(true);
    expect((await antwoord.json()).overgeslagen).toBe(0);
  }
  expect((await page.request.get(`/api/rekeningen/${rekeningId}`)).status()).toBe(404);
  const eind = RekeningenSchema.parse(await (await page.request.get('/api/rekeningen')).json());
  expect(eind.netto).toBe(begin.netto);
  expect(eind.groepen.flatMap((g) => g.rekeningen)).toEqual(begin.groepen.flatMap((g) => g.rekeningen));
});

for (const thema of ['light', 'dark'] as const) {
  for (const breedte of [1440, 390]) {
    test(`kiezers en regeldialoog zijn toegankelijk en passen op ${breedte}px (${thema})`, async ({ page }, info) => {
      await page.setViewportSize({ width: breedte, height: 900 });
      await page.emulateMedia({ colorScheme: thema });
      const t = (await openLijst(page))[0];
      if (!t) throw new Error('Transactie ontbreekt');
      await page.locator(`[data-id="${t.id}"] [data-categorie]`).click();
      await expect(page.getByRole('combobox', { name: 'Zoek een categorie' })).toBeVisible();
      await page.waitForTimeout(250);
      expect(
        (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.help}`),
      ).toEqual([]);
      await page.screenshot({ path: info.outputPath('categoriekiezer.png') });
      await page.keyboard.press('Escape');
      if (breedte === 1440) {
        await page.locator(`[data-id="${t.id}"]`).getByRole('checkbox').check();
        await expect(page.getByRole('region', { name: 'Selectie' })).toBeVisible();
        await page.waitForTimeout(300);
        expect(
          (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.flatMap((v) =>
            v.nodes.map((n) => `${v.id}: ${n.html} ${n.any[0]?.message ?? ''}`),
          ),
        ).toEqual([]);
        await page.getByRole('button', { name: 'Wis selectie' }).click();
      }
      await page.locator(`[data-id="${t.id}"] [data-rij]`).click();
      await page.getByRole('button', { name: /Ook voor toekomstige betalingen/ }).click();
      const dialoog = page.getByRole('dialog', { name: 'Regel maken', exact: true });
      await expect(dialoog).toBeVisible();
      const c = await andereCategorie(page, [t.categorieId]);
      await dialoog.getByRole('button', { name: t.categorie ?? 'Kies een categorie', exact: true }).click();
      await page.getByRole('option', { name: c.naam, exact: true }).click();
      await expect(dialoog.getByText(/^Raakt \d+ bestaande/)).toBeVisible();
      await expect(dialoog.getByRole('button', { name: /^Maak regel/ })).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(300);
      expect(
        (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.help}`),
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('regeldialoog.png') });
      await page.goto('/rekeningen');
      await page.getByRole('button', { name: 'Rekening toevoegen', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Rekening toevoegen', exact: true })).toBeVisible();
      expect(
        (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.help}`),
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('rekening-toevoegen.png') });
    });
  }
}
