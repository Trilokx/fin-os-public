import { type Budget, BudgetSchema, type BudgetVoorstel, BudgetVoorstelSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

function maakVoorstel(wijzig: (v: BudgetVoorstel) => void = () => {}): BudgetVoorstel {
  const cat = (id: string, naam: string, voorstel: number, extra = {}) => ({
    id,
    naam,
    groep: 'Wonen',
    laagBron: 'voorstel' as const,
    gemiddeld: voorstel,
    voorstel,
    eigen: null,
    bedrag: voorstel,
    laagVoorstel: 'vast' as const,
    lagenMogelijk: ['vast', 'niet-maandelijks', 'flexibel', 'zakelijk'] as const,
    maandenActief: 6,
    ...extra,
  });
  const v = {
    vandaag: '2026-10-01',
    basis: { van: '2026-04', tot: '2026-09', maanden: 6, jaarVan: '2025-10' },
    plan: { van: '2026-10', tot: '2027-09' },
    afronding: 500,
    lagen: [
      { laag: 'vast', totaal: 110_000, categorieen: [cat('c-huur', 'Huur', 110_000)] },
      {
        laag: 'flexibel',
        totaal: 38_000,
        categorieen: [
          cat('c-eten', 'Boodschappen', 38_000, { laagVoorstel: 'flexibel' }),
          cat('c-oud', 'Oud', 0, { gemiddeld: 0, maandenActief: 0, laagVoorstel: 'flexibel' }),
        ],
      },
    ],
    inkomen: 280_000,
    uitgaven: 148_000,
    sparen: 0,
    ruimte: 132_000,
    eenmalig: 0,
  } as unknown as BudgetVoorstel;
  wijzig(v);
  return BudgetVoorstelSchema.parse(v);
}

function maakBudget(wijzig: (b: Budget) => void = () => {}): Budget {
  const b: Budget = {
    vandaag: '2026-10-01',
    soort: 'envelope',
    planStart: '2026-10',
    maanden: [
      { maand: '2026-09', lopend: false, plan: false },
      { maand: '2026-10', lopend: true, plan: true },
    ],
    lagen: [
      {
        laag: 'flexibel',
        totaal: [
          { begroot: null, besteed: 40_000, over: null },
          { begroot: 30_000, besteed: 35_000, over: -5_000 },
        ],
        groepen: [
          {
            groep: 'Eten',
            totaal: [
              { begroot: null, besteed: 40_000, over: null },
              { begroot: 30_000, besteed: 35_000, over: -5_000 },
            ],
            categorieen: [
              {
                id: 'c-eten',
                naam: 'Boodschappen',
                laagBron: 'voorstel',
                cellen: [
                  { begroot: null, besteed: 40_000, over: null },
                  { begroot: 30_000, besteed: 35_000, over: -5_000 },
                ],
              },
            ],
          },
        ],
      },
    ],
    inkomen: [
      { begroot: null, ontvangen: 280_000 },
      { begroot: null, ontvangen: 0 },
    ],
    uitgaven: [
      { begroot: null, besteed: 40_000, over: null },
      { begroot: 30_000, besteed: 35_000, over: -5_000 },
    ],
    gezondheid: { negatieveBegrotingen: 109, vooruitBegroot: 48, gespiegeldeMaanden: 63 },
  };
  wijzig(b);
  return BudgetSchema.parse(b);
}

const basis = { '/api/dashboard': { json: maakDashboard() }, '/api/budget': { json: maakBudget() } };

type Aanroep = { pad: string; init?: RequestInit };
const posts = (aanroepen: Aanroep[], pad: string) =>
  aanroepen.filter((a) => a.pad === pad && a.init?.method === 'POST').map((a) => JSON.parse(String(a.init?.body)));

describe('Budget', () => {
  it('toont wat het budget in Actual onbetrouwbaar maakt en het voorstel met ruimte', async () => {
    mockFetch({ ...basis, '/api/budget/voorstel': { json: maakVoorstel() } });
    await renderApp('/budget');
    const actual = await screen.findByRole('region', { name: 'Het budget in Actual' });
    expect(within(actual).getByText('63 maanden waarin begroot gelijk was aan besteed')).toBeInTheDocument();
    expect(within(actual).getByText('109 negatieve begrotingen')).toBeInTheDocument();
    const plan = screen.getByRole('region', { name: 'Plan voor oktober 2026 t/m september 2027' });
    expect(within(plan).getByText('Ruimte')).toBeInTheDocument();
    expect(within(plan).getByText(/In Actual verandert niets/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vaste lasten' })).toBeInTheDocument();
    expect(document.title).toBe('Budget · Fin OS');
  });

  it('bewaart een eigen bedrag en een andere laag in het concept, en zet alles terug', async () => {
    let concept = maakVoorstel();
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/budget/voorstel': () => ({ json: concept }),
      '/api/budget/concept': () => {
        concept = maakVoorstel((v) => {
          const huur = v.lagen[0]?.categorieen[0];
          if (huur) {
            huur.eigen = 115_000;
            huur.bedrag = 115_000;
          }
        });
        return { json: concept };
      },
      '/api/budget/concept/wissen': () => ({ json: maakVoorstel() }),
    });
    const gebruiker = userEvent.setup();
    await renderApp('/budget');
    const veld = await screen.findByRole('textbox', { name: /^Plan voor Huur per maand/ });
    await gebruiker.type(veld, '1150{Enter}');
    await waitFor(() =>
      expect(posts(aanroepen, '/api/budget/concept')).toEqual([{ categorie: 'c-huur', bedrag: 115_000 }]),
    );
    await waitFor(() => expect(veld).toHaveValue('1150'));
    await gebruiker.selectOptions(screen.getByRole('combobox', { name: 'Laag van Boodschappen' }), 'vast');
    await waitFor(() =>
      expect(posts(aanroepen, '/api/budget/concept').at(-1)).toEqual({ categorie: 'c-eten', laag: 'vast' }),
    );
    await gebruiker.click(screen.getByRole('button', { name: 'Alles terug naar het voorstel' }));
    await waitFor(() => expect(posts(aanroepen, '/api/budget/concept/wissen')).toHaveLength(1));
  });

  it('zet het plan pas in Actual na bevestiging, met "Ongedaan maken"', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/budget/voorstel': { json: maakVoorstel() },
      '/api/budget/toepassen': {
        json: { groep: 'w-b', aantal: 600, omgezet: true, van: '2026-10', tot: '2027-09' },
      },
      '/api/wijzigingen/w-b/terugdraaien': { json: { teruggedraaid: 600, overgeslagen: 0, regelVerwijderd: false } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/budget');
    await gebruiker.click(await screen.findByRole('button', { name: 'Dit plan in Actual zetten…' }));
    const vraag = screen.getByRole('group', { name: 'Plan in Actual zetten' });
    expect(within(vraag).getByText(/envelopbudget blijft in Actual bewaard/)).toBeInTheDocument();
    await gebruiker.click(within(vraag).getByRole('button', { name: 'Annuleer' }));
    expect(posts(aanroepen, '/api/budget/toepassen')).toEqual([]);
    await gebruiker.click(screen.getByRole('button', { name: 'Dit plan in Actual zetten…' }));
    await gebruiker.click(screen.getByRole('button', { name: 'Ja, zet in Actual' }));
    await waitFor(() => expect(posts(aanroepen, '/api/budget/toepassen')).toEqual([{}]));
    expect(await screen.findByText('Plan in Actual gezet: 600 bedragen.')).toBeInTheDocument();
    await gebruiker.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
    await waitFor(() => expect(posts(aanroepen, '/api/wijzigingen/w-b/terugdraaien')).toHaveLength(1));
  });

  it('weigert een onleesbaar bedrag zonder iets te bewaren', async () => {
    const { aanroepen } = mockFetch({ ...basis, '/api/budget/voorstel': { json: maakVoorstel() } });
    const gebruiker = userEvent.setup();
    await renderApp('/budget');
    const veld = await screen.findByRole('textbox', { name: /^Plan voor Huur per maand/ });
    await gebruiker.type(veld, 'veel');
    expect(veld).toHaveAttribute('aria-invalid', 'true');
    await gebruiker.tab();
    expect(posts(aanroepen, '/api/budget/concept')).toEqual([]);
  });

  it('verbergt categorieën zonder uitgaven tot je ze opvraagt', async () => {
    mockFetch({ ...basis, '/api/budget/voorstel': { json: maakVoorstel() } });
    const gebruiker = userEvent.setup();
    await renderApp('/budget');
    const flex = await screen.findByRole('region', { name: 'Flexibel' });
    expect(within(flex).queryByText('Oud')).not.toBeInTheDocument();
    await gebruiker.click(within(flex).getByRole('button', { name: /Toon ook 1 categorie zonder uitgaven/ }));
    expect(within(flex).getByText('Oud')).toBeInTheDocument();
  });

  it('toont per maand besteed tegenover begroot, en eerlijk "geen plan" vóór de planstart', async () => {
    const { aanroepen } = mockFetch({ ...basis, '/api/budget/voorstel': { json: maakVoorstel() } });
    await renderApp('/budget?weergave=maanden&aantal=3');
    const kaart = await screen.findByRole('region', { name: 'Begroot en besteed' });
    expect(within(kaart).getAllByText('geen plan').length).toBeGreaterThan(0);
    expect(within(kaart).getAllByText(/50 te veel$/).length).toBeGreaterThan(0);
    expect(within(kaart).getByRole('columnheader', { name: 'oktober 2026 (lopend)' })).toBeInTheDocument();
    const vraag = aanroepen.find((a) => a.pad.startsWith('/api/budget?'));
    expect(new URL(vraag?.pad ?? '', 'http://x').searchParams.get('maanden')).toBe('3');
  });

  it('meldt een fout met opnieuw proberen', async () => {
    mockFetch({ ...basis, '/api/budget/voorstel': { status: 500, json: { fout: 'Kapot' } } });
    await renderApp('/budget');
    expect(await screen.findByText('Het budget kon niet worden geladen', {}, { timeout: 4000 })).toBeInTheDocument();
  });
});
