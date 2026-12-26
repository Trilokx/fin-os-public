import { type Doel, type Doelen, DoelenSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const doel = (extra: Partial<Doel>): Doel => ({
  id: 'buffer',
  naam: 'Buffer',
  rekeningId: 'r-buffer',
  rekening: 'Buffer',
  soort: 'sparen',
  doelBedrag: 600_000,
  deadline: '2027-03-31',
  inlegPerMaand: 25_000,
  prioriteit: 1,
  bevestigd: true,
  saldo: 420_000,
  resterend: 180_000,
  voortgang: 70,
  nodigPerMaand: 30_000,
  gemiddeldeInleg: 20_000,
  inleg: [],
  verwachtBereikt: '2027-07',
  status: 'achter',
  ...extra,
});

function maakDoelen(wijzig: (t: Doelen) => void = () => {}): Doelen {
  const t: Doelen = {
    vandaag: '2026-10-01',
    doelen: [
      doel({}),
      doel({
        id: 'freo',
        naam: 'Freo lening',
        rekeningId: 'r-freo',
        rekening: 'Freo lening',
        soort: 'aflossen',
        doelBedrag: null,
        deadline: null,
        inlegPerMaand: null,
        prioriteit: 2,
        saldo: -620_000,
        resterend: 620_000,
        voortgang: 12,
        nodigPerMaand: null,
        gemiddeldeInleg: 0,
        verwachtBereikt: null,
        status: 'onbekend',
      }),
      doel({
        id: 'laptop',
        naam: 'Nieuwe laptop',
        rekeningId: null,
        rekening: null,
        prioriteit: 3,
        bevestigd: false,
        saldo: null,
        resterend: null,
        voortgang: null,
        nodigPerMaand: null,
        gemiddeldeInleg: null,
        verwachtBereikt: null,
        status: 'onbekend',
      }),
    ],
    beschikbaar: [{ rekeningId: 'r-transport', naam: 'Transport', soort: 'sparen' }],
    bron: 'config',
  };
  wijzig(t);
  return DoelenSchema.parse(t);
}

const basis = { '/api/dashboard': { json: maakDashboard() } };

describe('Doelen', () => {
  it('toont per doel de voortgang, het tempo en wat dat betekent', async () => {
    mockFetch({ ...basis, '/api/doelen': { json: maakDoelen() } });
    await renderApp('/doelen');
    const buffer = await screen.findByRole('region', { name: /^Buffer/ });
    expect(within(buffer).getByText('Achter op schema')).toBeInTheDocument();
    expect(within(buffer).getByRole('progressbar', { name: 'Voortgang Buffer' })).toHaveAttribute(
      'aria-valuenow',
      '70',
    );
    expect(within(buffer).getByText(/bereikt in juli 2027/)).toBeInTheDocument();
    const freo = screen.getByRole('region', { name: /^Freo lening/ });
    expect(within(freo).getByText(/schuld/)).toBeInTheDocument();
    expect(within(freo).getByText(/niets bij/)).toBeInTheDocument();
    const laptop = screen.getByRole('region', { name: /^Nieuwe laptop/ });
    expect(within(laptop).getByText('Voorstel')).toBeInTheDocument();
    expect(within(laptop).getByText(/Geen rekening gekoppeld/)).toBeInTheDocument();
    expect(within(laptop).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(/oude doelenlijst/)).toBeInTheDocument();
    expect(document.title).toBe('Doelen · Fin OS');
  });

  it('voegt een doel toe op een vrije rekening en controleert de invoer', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/doelen': (init) => ({
        json: maakDoelen((t) => {
          if (init?.method === 'POST') t.bron = 'app';
        }),
      }),
    });
    const gebruiker = userEvent.setup();
    await renderApp('/doelen');
    await gebruiker.click(await screen.findByRole('button', { name: 'Doel toevoegen' }));
    const venster = await screen.findByRole('dialog', { name: 'Doel toevoegen' });
    await gebruiker.type(within(venster).getByLabelText('Naam'), 'Nieuwe auto');
    expect(within(venster).getByLabelText('Rekening')).toHaveValue('r-transport');
    await gebruiker.type(within(venster).getByLabelText('Doelbedrag in euro'), 'veel');
    await gebruiker.click(within(venster).getByRole('button', { name: 'Voeg toe' }));
    expect(within(venster).getByRole('alert')).toHaveTextContent(/2500,50/);
    await gebruiker.clear(within(venster).getByLabelText('Doelbedrag in euro'));
    await gebruiker.type(within(venster).getByLabelText('Doelbedrag in euro'), '5000');
    await gebruiker.type(within(venster).getByLabelText('Gepland per maand (optioneel)'), '200,50');
    await gebruiker.click(within(venster).getByRole('button', { name: 'Voeg toe' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const post = aanroepen.find((a) => a.pad === '/api/doelen' && a.init?.method === 'POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      naam: 'Nieuwe auto',
      rekeningId: 'r-transport',
      soort: 'sparen',
      doelBedrag: 500_000,
      deadline: null,
      inlegPerMaand: 20_050,
      prioriteit: 4,
      bevestigd: true,
    });
    expect(await screen.findByText('Doel toegevoegd.')).toBeInTheDocument();
  });

  it('wijzigt een aflosdoel zonder doelbedrag en verwijdert pas na bevestigen', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/doelen': { json: maakDoelen() },
      '/api/doelen/freo/verwijderen': { json: maakDoelen((t) => t.doelen.splice(1, 1)) },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/doelen');
    await gebruiker.click(await screen.findByRole('button', { name: 'Wijzig Freo lening' }));
    const venster = await screen.findByRole('dialog', { name: 'Freo lening wijzigen' });
    expect(within(venster).queryByLabelText('Doelbedrag in euro')).not.toBeInTheDocument();
    expect(within(venster).getByText(/Rente rekenen we niet mee/)).toBeInTheDocument();
    await gebruiker.click(within(venster).getByRole('button', { name: 'Verwijder doel' }));
    expect(aanroepen.some((a) => a.pad === '/api/doelen/freo/verwijderen')).toBe(false);
    await gebruiker.click(within(venster).getByRole('button', { name: 'Ja, verwijder' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Freo lening/ })).not.toBeInTheDocument());
  });

  it('nodigt uit tot een eerste doel als er nog geen zijn', async () => {
    mockFetch({ ...basis, '/api/doelen': { json: maakDoelen((t) => t.doelen.splice(0)) } });
    await renderApp('/doelen');
    expect(await screen.findByText('Nog geen doelen')).toBeInTheDocument();
  });
});
