import { type Reeks, type Terugkerend, TerugkerendSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';
import { ritmeTekst } from './TerugkerendPage';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const reeks = (extra: Partial<Reeks>): Reeks => ({
  sleutel: 'inc:uit:NL01:M',
  naam: 'Verzekeraar',
  richting: 'uit',
  ritme: 'maand',
  bedrag: 15_235,
  bedragMin: 15_235,
  bedragMax: 15_235,
  vast: true,
  dag: 27,
  laatste: '2026-09-27',
  volgende: '2026-10-27',
  status: 'actief',
  logo: null,
  abonnement: false,
  sparen: false,
  categorieId: 'c-verzekering',
  categorie: 'Verzekering',
  rekening: 'Hoofdrekening',
  aantal: 12,
  perMaand: 15_235,
  prijsstijging: null,
  gebruiker: null,
  herkend: 'incasso',
  rekeningId: 'r-hoofd',
  betalerId: 'p-verzekeraar',
  schema: null,
  ...extra,
});

function maakTerugkerend(wijzig: (t: Terugkerend) => void = () => {}): Terugkerend {
  const t: Terugkerend = {
    vandaag: '2026-10-01',
    reeksen: [
      reeks({}),
      reeks({
        sleutel: 'naam:uit:netflix',
        naam: 'Netflix',
        bedrag: 1_499,
        bedragMin: 1_299,
        bedragMax: 1_499,
        vast: false,
        dag: 8,
        volgende: '2026-10-08',
        abonnement: true,
        perMaand: 1_499,
        prijsstijging: { van: 1_299, naar: 1_499, datum: '2026-09-08' },
        herkend: 'naam',
      }),
      reeks({ sleutel: 'inc:uit:NL02:M', naam: 'Sportschool', status: 'gemist', volgende: '2026-09-02', dag: 2 }),
      reeks({
        sleutel: 'naam:in:werkgever',
        naam: 'Werkgever',
        richting: 'in',
        bedrag: 280_000,
        bedragMin: 280_000,
        bedragMax: 280_000,
        dag: 24,
        volgende: '2026-10-24',
        perMaand: 280_000,
        herkend: 'naam',
      }),
    ],
    komend: [
      {
        datum: '2026-10-01',
        sleutel: 'inc:uit:NL02:M',
        naam: 'Sportschool',
        logo: null,
        categorie: 'Sport & fitness',
        bedrag: -15_235,
        gemist: true,
      },
      {
        datum: '2026-10-08',
        sleutel: 'naam:uit:netflix',
        naam: 'Netflix',
        logo: 'netflix',
        categorie: 'Streaming & apps',
        bedrag: -1_499,
        gemist: false,
      },
      {
        datum: '2026-10-24',
        sleutel: 'naam:in:werkgever',
        naam: 'Werkgever',
        logo: null,
        categorie: 'Salaris',
        bedrag: 280_000,
        gemist: false,
      },
      {
        datum: '2026-10-27',
        sleutel: 'inc:uit:NL01:M',
        naam: 'Verzekeraar',
        logo: null,
        categorie: 'Verzekering',
        bedrag: -15_235,
        gemist: false,
      },
    ],
    totalen: { uitPerMaand: 16_734, inPerMaand: 280_000, abonnementenPerMaand: 1_499, sparenPerMaand: 0 },
    genegeerd: [reeks({ sleutel: 'naam:uit:loterij', naam: 'Loterij', gebruiker: 'genegeerd' })],
    schemasZonderReeks: [],
  };
  wijzig(t);
  return TerugkerendSchema.parse(t);
}

const basis = { '/api/dashboard': { json: maakDashboard() } };

describe('ritme als tekst', () => {
  it('noemt het ritme en de gewone dag', () => {
    expect(ritmeTekst({ ritme: 'maand', dag: 27 })).toBe('elke maand rond de 27e');
    expect(ritmeTekst({ ritme: 'week', dag: null })).toBe('elke week');
  });
});

describe('Terugkerend', () => {
  it('toont totalen, de komende 30 dagen en de reeksen met hun kenmerken', async () => {
    mockFetch({ ...basis, '/api/terugkerend': { json: maakTerugkerend() } });
    await renderApp('/terugkerend');
    const komend = await screen.findByRole('region', { name: 'Komende 30 dagen' });
    expect(within(komend).getByText('Vandaag')).toBeInTheDocument();
    expect(within(komend).getByText('nog niet gezien')).toBeInTheDocument();
    const lijst = screen.getByRole('region', { name: 'Vaste lasten en inkomsten' });
    expect(within(lijst).getByText('Abonnement')).toBeInTheDocument();
    expect(within(lijst).getByText('Verwacht, niet gezien')).toBeInTheDocument();
    expect(within(lijst).getByText(/Duurder sinds 8 sep: van/)).toBeInTheDocument();
    expect(within(lijst).getByText(/elke maand rond de 27e · volgende 27 okt · Verzekering/)).toBeInTheDocument();
    expect(document.title).toBe('Terugkerend · Fin OS');
  });

  it('filtert op abonnementen en inkomsten', async () => {
    mockFetch({ ...basis, '/api/terugkerend': { json: maakTerugkerend() } });
    const gebruiker = userEvent.setup();
    await renderApp('/terugkerend');
    const lijst = await screen.findByRole('region', { name: 'Vaste lasten en inkomsten' });
    await gebruiker.click(within(lijst).getByRole('radio', { name: 'Abonnementen' }));
    expect(within(lijst).getAllByRole('listitem')).toHaveLength(1);
    await gebruiker.click(within(lijst).getByRole('radio', { name: 'Inkomsten' }));
    expect(within(lijst).getByRole('link', { name: 'Werkgever' })).toBeInTheDocument();
    // Vaste lasten: uitgaven zonder de abonnementen en het sparen.
    await gebruiker.click(within(lijst).getByRole('radio', { name: 'Vaste lasten' }));
    expect(within(lijst).getAllByRole('listitem')).toHaveLength(2);
    expect(within(lijst).queryByRole('link', { name: 'Netflix' })).not.toBeInTheDocument();
  });

  it('noemt een reeks waar je nog niets van vond "nieuw herkend", en een bevestigde niet meer apart', async () => {
    const t = maakTerugkerend((x) => {
      const eerste = x.reeksen[0];
      if (eerste) eerste.gebruiker = 'bevestigd';
    });
    mockFetch({ ...basis, '/api/terugkerend': { json: t } });
    await renderApp('/terugkerend');
    const lijst = await screen.findByRole('region', { name: 'Vaste lasten en inkomsten' });
    expect(within(lijst).queryByText('Bevestigd')).not.toBeInTheDocument();
    expect(within(lijst).getAllByText('Nieuw herkend')).toHaveLength(3);
  });

  it('bewaart bevestigen en negeren, en toont genegeerde reeksen weer op verzoek', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/terugkerend': { json: maakTerugkerend() },
      '/api/terugkerend/status': { json: maakTerugkerend() },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/terugkerend');
    await gebruiker.click(await screen.findByRole('button', { name: 'Bevestig Verzekeraar' }));
    await gebruiker.click(screen.getByRole('button', { name: 'Negeer Netflix' }));
    await gebruiker.click(screen.getByRole('button', { name: '1 genegeerde reeks' }));
    await gebruiker.click(screen.getByRole('button', { name: 'Toch tonen' }));
    await waitFor(() =>
      expect(
        aanroepen.filter((a) => a.pad === '/api/terugkerend/status').map((a) => JSON.parse(String(a.init?.body))),
      ).toEqual([
        { sleutel: 'inc:uit:NL01:M', status: 'bevestigd' },
        { sleutel: 'naam:uit:netflix', status: 'genegeerd' },
        { sleutel: 'naam:uit:loterij', status: null },
      ]),
    );
  });

  it('zet een bevestigde reeks in Actual en biedt ongedaan maken aan', async () => {
    const t = maakTerugkerend((x) => {
      const [eerste, tweede] = x.reeksen;
      if (eerste) eerste.gebruiker = 'bevestigd';
      if (tweede) tweede.schema = { id: 's-1', naam: 'Netflix', volgende: '2026-10-08' };
      x.schemasZonderReeks = [{ id: 's-2', naam: 'Oude lening', volgende: null }];
    });
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/terugkerend': { json: t },
      '/api/terugkerend/schema': { json: { groep: 'w-1', schema: 's-3', naam: 'Verzekeraar' } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/terugkerend');
    const lijst = await screen.findByRole('region', { name: 'Vaste lasten en inkomsten' });
    expect(within(lijst).getByText('In Actual')).toBeInTheDocument();
    expect(within(lijst).getByText(/In Actual zonder herkende reeks: Oude lening/)).toBeInTheDocument();
    // Alleen een bevestigde reeks zonder post krijgt de knop.
    expect(within(lijst).getAllByRole('button', { name: /^Zet .* in Actual$/ })).toHaveLength(1);
    await gebruiker.click(within(lijst).getByRole('button', { name: 'Zet Verzekeraar in Actual' }));
    expect(await screen.findByText(/"Verzekeraar" staat nu als terugkerende post in Actual/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
    const verzoek = aanroepen.find((a) => a.pad === '/api/terugkerend/schema');
    expect(JSON.parse(String(verzoek?.init?.body))).toEqual({ sleutel: 'inc:uit:NL01:M' });
  });

  it('toont de komende twee weken op het Dashboard', async () => {
    mockFetch({ ...basis, '/api/terugkerend': { json: maakTerugkerend() } });
    await renderApp('/');
    const kaart = await screen.findByRole('region', { name: 'Agenda' });
    expect(await within(kaart).findByText('Netflix')).toBeInTheDocument();
    // Werkgever valt na twee weken: niet op het Dashboard.
    expect(within(kaart).queryByText('Werkgever')).not.toBeInTheDocument();
  });

  it('zet deadlines van doelen binnen drie maanden in de agenda, en niet die van later of al gehaald', async () => {
    const t = maakTerugkerend();
    const doel = (id: string, naam: string, deadline: string | null, resterend: number) => ({
      id,
      naam,
      rekeningId: null,
      rekening: null,
      soort: 'sparen' as const,
      doelBedrag: 100_000,
      deadline,
      inlegPerMaand: null,
      prioriteit: 1,
      bevestigd: true,
      saldo: null,
      resterend,
      voortgang: null,
      nodigPerMaand: null,
      gemiddeldeInleg: null,
      inleg: [],
      verwachtBereikt: null,
      status: 'onbekend' as const,
    });
    const plus = (n: number) => {
      const d = new Date(`${t.vandaag}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    mockFetch({
      ...basis,
      '/api/terugkerend': { json: t },
      '/api/doelen': {
        json: {
          vandaag: t.vandaag,
          bron: 'app',
          beschikbaar: [],
          doelen: [
            doel('a', 'Vakantie', plus(40), 50_000),
            doel('b', 'Auto', plus(200), 50_000),
            doel('c', 'Buffer', plus(20), 0),
          ],
        },
      },
    });
    await renderApp('/');
    const kaart = await screen.findByRole('region', { name: 'Agenda' });
    expect(await within(kaart).findByText(/Vakantie/)).toBeInTheDocument();
    expect(within(kaart).getByText('nog € 500')).toBeInTheDocument();
    expect(within(kaart).queryByText(/Auto/)).not.toBeInTheDocument();
    expect(within(kaart).queryByText(/Buffer/)).not.toBeInTheDocument();
  });
});
