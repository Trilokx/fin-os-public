import { type RegelProef, type RegelRij, type Regels, RegelsSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const rij = (extra: Partial<RegelRij>): RegelRij => ({
  id: 'r-ah',
  fase: 'normaal',
  beschrijving: 'Omschrijving past bij "albert heijn|ah to go"',
  categorieId: 'c-eten',
  categorie: 'Boodschappen',
  bewerkbaar: { veld: 'imported_payee', op: 'matches', waarde: 'albert heijn|ah to go' },
  beoordeelbaar: true,
  geldig: true,
  geraakt: 34,
  recent: 12,
  laatste: '2026-09-28',
  anders: 2,
  ...extra,
});

const regels = (): Regels =>
  RegelsSchema.parse({
    regels: [
      rij({}),
      rij({
        id: 'r-oud',
        beschrijving: 'Omschrijving past bij "oude sportschool"',
        categorie: 'Huur',
        categorieId: 'c-huur',
        bewerkbaar: { veld: 'imported_payee', op: 'matches', waarde: 'oude sportschool' },
        geraakt: 3,
        recent: 0,
        laatste: '2024-02-01',
        anders: 0,
      }),
      rij({
        id: 'r-fout',
        beschrijving: 'Omschrijving past bij "ah("',
        geldig: false,
        geraakt: 0,
        recent: 0,
        laatste: null,
        anders: 0,
      }),
      rij({
        id: 'r-post',
        fase: 'na',
        beschrijving: 'Payee is "p-1"',
        bewerkbaar: null,
        beoordeelbaar: false,
        categorieId: null,
        categorie: null,
        geraakt: 0,
        recent: 0,
        laatste: null,
        anders: 0,
      }),
    ],
    samenvatting: { totaal: 4, nietRecent: 2, ongeldig: 1, nietBeoordeelbaar: 1 },
  });

const proef: RegelProef = {
  geldig: true,
  totaal: 30,
  zonderCategorie: 1,
  anders: 2,
  gelijk: 27,
  voorbeelden: [maakTransactie({ id: 'v1', naam: 'Albert Heijn' })],
  overlap: [],
};

const basis = {
  '/api/dashboard': { json: maakDashboard() },
  '/api/opties': { json: maakOpties() },
  '/api/regels': { json: regels() },
};

describe('Regels', () => {
  it('toont elke regel met wat ze raakt, en filtert en zoekt', async () => {
    mockFetch(basis);
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/regels');
    const kaart = await screen.findByRole('region', { name: '4 regels' });
    expect(within(kaart).getByText(/2 raakten het afgelopen jaar niets · 1 ongeldig/)).toBeInTheDocument();
    expect(within(kaart).getAllByRole('listitem')).toHaveLength(4);
    expect(within(kaart).getByText(/Raakt 34, laatst 28 sep/)).toBeInTheDocument();
    expect(within(kaart).getByText('Ongeldig patroon: raakt nooit iets')).toBeInTheDocument();
    expect(within(kaart).getByText('Als laatste')).toBeInTheDocument();
    // Een regel van een andere vorm kun je hier niet aanpassen of verwijderen.
    expect(within(kaart).queryByRole('button', { name: /Payee is/ })).not.toBeInTheDocument();

    await gebruiker.click(within(kaart).getByRole('radio', { name: 'Niets geraakt' }));
    expect(within(kaart).getAllByRole('listitem')).toHaveLength(2);
    await gebruiker.click(within(kaart).getByRole('radio', { name: 'Alle' }));
    await gebruiker.type(within(kaart).getByRole('searchbox', { name: 'Zoek in regels' }), 'huur');
    expect(within(kaart).getAllByRole('listitem')).toHaveLength(1);
    expect(document.title).toBe('Regels · Fin OS');
  });

  it('past een regel aan na een proef, en biedt ongedaan maken aan', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/regels/proef': { json: proef },
      '/api/regels/r-ah/wijzigen': { json: { groep: 'w-1' } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/regels');
    await gebruiker.click(await screen.findByRole('button', { name: /Pas regel aan: .*albert heijn/ }));
    const venster = await screen.findByRole('dialog', { name: 'Regel aanpassen' });
    const patroon = within(venster).getByRole('textbox', { name: 'Patroon' });
    expect(patroon).toHaveValue('albert heijn|ah to go');
    await gebruiker.clear(patroon);
    await gebruiker.type(patroon, 'albert heijn');
    expect(await within(venster).findByText('Raakt 30 bestaande transacties')).toBeInTheDocument();
    await gebruiker.click(within(venster).getByRole('button', { name: 'Bewaar in Actual' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const verzoek = aanroepen.find((a) => a.pad === '/api/regels/r-ah/wijzigen');
    expect(JSON.parse(String(verzoek?.init?.body))).toEqual({
      op: 'matches',
      waarde: 'albert heijn',
      categorie: 'c-eten',
    });
    expect(await screen.findByText(/Regel aangepast/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
  });

  it('blokkeert een ongeldig patroon', async () => {
    mockFetch({ ...basis, '/api/regels/proef': { json: { ...proef, geldig: false, totaal: 0, voorbeelden: [] } } });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/regels');
    await gebruiker.click(await screen.findByRole('button', { name: /Pas regel aan: .*albert heijn/ }));
    const venster = await screen.findByRole('dialog', { name: 'Regel aanpassen' });
    await gebruiker.type(within(venster).getByRole('textbox', { name: 'Patroon' }), '(');
    expect(await within(venster).findByText(/Dit patroon is ongeldig/)).toBeInTheDocument();
    expect(within(venster).getByRole('button', { name: 'Bewaar in Actual' })).toBeDisabled();
  });

  it('verwijdert pas na bevestigen', async () => {
    const { aanroepen } = mockFetch({ ...basis, '/api/regels/r-oud/verwijderen': { json: { groep: 'w-2' } } });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/regels');
    await gebruiker.click(await screen.findByRole('button', { name: /Verwijder regel: .*oude sportschool/ }));
    const venster = await screen.findByRole('dialog', { name: 'Regel verwijderen?' });
    expect(aanroepen.some((a) => a.pad.endsWith('/verwijderen'))).toBe(false);
    await gebruiker.click(within(venster).getByRole('button', { name: 'Verwijder uit Actual' }));
    expect(await screen.findByText('Regel verwijderd uit Actual.')).toBeInTheDocument();
    expect(aanroepen.some((a) => a.pad === '/api/regels/r-oud/verwijderen')).toBe(true);
  });

  it('staat als kaart op Instellingen, met een link naar de lijst', async () => {
    mockFetch({
      ...basis,
      '/api/gezondheid': {
        json: {
          vandaag: '2026-09-30',
          controles: [
            { sleutel: 'regels', groep: 'gegevens', titel: 'Regels', status: 'goed', tekst: '197 regels in Actual.' },
          ],
          samenvatting: { goed: 1, letOp: 0, fout: 0, onbekend: 0 },
        },
      },
    });
    await renderApp('/instellingen');
    const kaart = await screen.findByRole('region', { name: 'Regels' });
    expect(within(kaart).getByText('197 regels in Actual.')).toBeInTheDocument();
    expect(within(kaart).getByRole('link', { name: 'Bekijk' })).toHaveAttribute('href', '/instellingen/regels');
  });
});
