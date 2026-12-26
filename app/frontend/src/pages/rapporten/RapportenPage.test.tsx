import { type Rapport, RapportSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakOpties, mockFetch, renderApp } from '../../test/hulp';
import { vraagVan, weergaveVoor } from './zoek';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

function maakRapport(wijzig: (r: Rapport) => void = () => {}): Rapport {
  const r: Rapport = {
    soort: 'uitgaven',
    periode: '6m',
    van: '2026-07-01',
    tot: '2026-09-30',
    per: 'maand',
    groepeer: 'groep',
    vandaag: '2026-09-30',
    vakken: [
      { sleutel: '2026-07', van: '2026-07-01', tot: '2026-07-31', lopend: false },
      { sleutel: '2026-08', van: '2026-08-01', tot: '2026-08-31', lopend: false },
      { sleutel: '2026-09', van: '2026-09-01', tot: '2026-09-30', lopend: true },
    ],
    reeksen: [
      { id: 'groep:Vaste lasten', naam: 'Vaste lasten', rol: 'deel', waarden: [90_000, 90_000, 95_000] },
      { id: 'groep:Dagelijks', naam: 'Dagelijks', rol: 'deel', waarden: [30_000, 25_000, 10_000] },
    ],
    rijen: [
      { id: 'groep:Vaste lasten', naam: 'Vaste lasten', bedrag: 275_000, aantal: 3 },
      { id: 'groep:Dagelijks', naam: 'Dagelijks', bedrag: 65_000, aantal: 40 },
    ],
    totaal: 340_000,
    aantal: 43,
    zonderCategorie: { aantal: 2, bedrag: -1_500 },
    sankey: null,
    opmerking: null,
  };
  wijzig(r);
  return RapportSchema.parse(r);
}

const basis = {
  '/api/dashboard': { json: maakDashboard() },
  '/api/opties': { json: maakOpties() },
};
const vragen = (aanroepen: Array<{ pad: string; init?: RequestInit }>) =>
  aanroepen
    .filter((a) => a.pad.startsWith('/api/rapport?') || a.pad === '/api/rapport')
    .map((a) => new URL(a.pad, 'http://x').searchParams);

describe('vraag uit het adres', () => {
  it('vult standaarden in en laat wat niet bij de soort past weg', () => {
    expect(vraagVan({})).toEqual({ soort: 'uitgaven', periode: '6m', groepeer: 'groep', weergave: 'gestapeld' });
    expect(vraagVan({ soort: 'vermogen', categorie: ['c-1'], winkel: ['AH'], weergave: 'donut' })).toEqual({
      soort: 'vermogen',
      periode: '6m',
      groepeer: 'groep',
      weergave: 'lijn',
    });
    // Een eigen periode zonder beide datums valt terug op zes maanden.
    expect(vraagVan({ periode: 'eigen', van: '2026-01-01' }).periode).toBe('6m');
    expect(vraagVan({ periode: 'eigen', van: '2026-01-01', tot: '2026-03-31' })).toMatchObject({
      periode: 'eigen',
      van: '2026-01-01',
      tot: '2026-03-31',
    });
    expect(weergaveVoor('kasstroom', 'sankey')).toBe('sankey');
    expect(weergaveVoor('uitgaven', 'sankey')).toBe('gestapeld');
  });
});

describe('Rapporten', () => {
  it('toont het totaal, de delen met hun aandeel en wat er nog niet meetelt', async () => {
    mockFetch({ ...basis, '/api/rapport': { json: maakRapport() } });
    await renderApp('/rapporten');
    const kaart = await screen.findByRole('region', { name: 'Uitgegeven' });
    expect(within(kaart).getByText('43 transacties')).toBeInTheDocument();
    expect(within(kaart).getByText(/2 transacties tellen niet mee/)).toBeInTheDocument();
    expect(
      within(kaart).getByRole('link', { name: /^Vaste lasten: .*, 81%\. Toon de transacties$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Uitgaven per groep' })).toBeInTheDocument();
    expect(document.title).toBe('Rapporten · Fin OS');
  });

  it('klikt van een groep door naar de transacties van alle categorieën in die groep', async () => {
    mockFetch({
      ...basis,
      '/api/rapport': {
        json: maakRapport((r) => {
          r.rijen = [{ id: 'groep:Wonen', naam: 'Wonen', bedrag: 1_000, aantal: 1 }];
        }),
      },
    });
    await renderApp('/rapporten');
    const link = await screen.findByRole('link', { name: /^Wonen: / });
    const adres = decodeURIComponent(link.getAttribute('href') ?? '');
    expect(adres).toContain('/transacties');
    expect(adres).toContain('c-huur');
    expect(adres).toContain('2026-07-01');
  });

  it('wisselt van soort en periode en vraagt de server om precies dat', async () => {
    const { aanroepen } = mockFetch({ ...basis, '/api/rapport': { json: maakRapport() } });
    const gebruiker = userEvent.setup();
    await renderApp('/rapporten');
    await screen.findByRole('region', { name: 'Uitgegeven' });
    await gebruiker.click(screen.getByRole('radio', { name: 'Inkomsten' }));
    await waitFor(() => expect(vragen(aanroepen).at(-1)?.get('soort')).toBe('inkomsten'));
    await gebruiker.click(screen.getByRole('button', { name: /^Periode/ }));
    await gebruiker.click(await screen.findByRole('button', { name: 'Dit jaar' }));
    await waitFor(() => expect(vragen(aanroepen).at(-1)?.get('periode')).toBe('dit-jaar'));
    // De weergave is alleen voor het scherm: die gaat niet mee naar de server.
    expect(vragen(aanroepen).every((v) => !v.has('weergave'))).toBe(true);
  });

  it('laat alle bedragen per periode als tabel zien', async () => {
    mockFetch({ ...basis, '/api/rapport': { json: maakRapport() } });
    const gebruiker = userEvent.setup();
    await renderApp('/rapporten');
    const kaart = await screen.findByRole('region', { name: 'Uitgaven per groep' });
    await gebruiker.click(within(kaart).getByRole('radio', { name: 'Tabel' }));
    const tabel = within(kaart).getByRole('table');
    expect(within(tabel).getAllByRole('row')).toHaveLength(4);
    expect(within(tabel).getByText('september 2026 (lopend)')).toBeInTheDocument();
  });

  it('biedt een CSV-download van precies dit rapport', async () => {
    mockFetch({ ...basis, '/api/rapport': { json: maakRapport() } });
    await renderApp('/rapporten?soort=kasstroom&periode=12m');
    await screen.findByRole('region', { name: 'Uitgegeven' });
    const link = screen.getByRole('link', { name: 'CSV downloaden' });
    expect(link).toHaveAttribute('download');
    const adres = new URL(link.getAttribute('href') ?? '', 'http://x');
    expect(adres.pathname).toBe('/api/rapport.csv');
    expect(adres.searchParams.get('soort')).toBe('kasstroom');
    expect(adres.searchParams.get('periode')).toBe('12m');
  });

  it('bewaart wat je ziet als weergave en haalt een bewaarde weergave terug', async () => {
    const lijst = {
      weergaven: [
        {
          id: 'r-1',
          naam: 'Vermogen dit jaar',
          vraag: { soort: 'vermogen', periode: 'dit-jaar', groepeer: 'groep' },
          gemaakt: '2026-09-30T10:00:00.000Z',
        },
      ],
    };
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/rapport': { json: maakRapport() },
      '/api/rapporten/weergaven': (init) =>
        init?.method === 'POST'
          ? {
              json: {
                id: 'r-2',
                naam: 'Drie maanden',
                vraag: JSON.parse(String(init.body)).vraag,
                gemaakt: '2026-09-30T10:00:00.000Z',
              },
            }
          : { json: lijst },
    });
    const gebruiker = userEvent.setup();
    const { router } = await renderApp('/rapporten?periode=3m');
    await screen.findByRole('region', { name: 'Uitgegeven' });
    await gebruiker.click(screen.getByRole('button', { name: 'Weergaven' }));
    const paneel = await screen.findByRole('dialog', { name: 'Bewaarde weergaven' });
    await gebruiker.type(within(paneel).getByLabelText('Bewaar wat je nu ziet als'), 'Drie maanden');
    await gebruiker.click(within(paneel).getByRole('button', { name: 'Bewaar' }));
    await waitFor(() =>
      expect(aanroepen.find((a) => a.pad === '/api/rapporten/weergaven' && a.init?.method === 'POST')).toBeDefined(),
    );
    const post = aanroepen.find((a) => a.pad === '/api/rapporten/weergaven' && a.init?.method === 'POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      naam: 'Drie maanden',
      vraag: { soort: 'uitgaven', periode: '3m', groepeer: 'groep', weergave: 'gestapeld' },
    });
    expect(await screen.findByText('Weergave "Drie maanden" bewaard.')).toBeInTheDocument();

    // Het paneel staat nog open: kies een bewaarde weergave.
    await gebruiker.click(await within(paneel).findByRole('button', { name: 'Vermogen dit jaar' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ soort: 'vermogen', periode: 'dit-jaar' }));
  });

  it('zegt eerlijk dat het vermogen onbekend is als niet alle rekeningen al bestonden', async () => {
    mockFetch({
      ...basis,
      '/api/rapport': {
        json: maakRapport((r) => {
          r.soort = 'vermogen';
          r.totaal = null;
          r.opmerking = 'Het vermogen is pas bekend vanaf 15 augustus 2026: toen bestonden alle rekeningen.';
        }),
      },
    });
    await renderApp('/rapporten?soort=vermogen');
    expect(await screen.findByText('Onbekend: niet alle rekeningen bestonden al.')).toBeInTheDocument();
    expect(screen.getByText(/pas bekend vanaf 15 augustus 2026/)).toBeInTheDocument();
  });
});
