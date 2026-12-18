import type { KaartVoorbeeld } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const voorbeeld = (extra: Partial<KaartVoorbeeld> = {}): KaartVoorbeeld => ({
  rekening: 'Creditcard',
  regels: 3,
  van: '2026-09-01',
  tot: '2026-09-29',
  aanwezig: 1,
  nieuw: [{ datum: '2026-09-29', naam: 'NIEUWE WINKEL', bedrag: -1_234 }],
  gekoppeld: [
    {
      datum: '2026-09-27',
      naam: 'AFLOSSING',
      bedrag: 50_000,
      bestaand: { datum: '2026-09-26', naam: 'Hoofdrekening', bedrag: 50_000 },
    },
  ],
  fouten: [],
  sleutel: 'abc123',
  ...extra,
});

const basis = { '/api/dashboard': { json: maakDashboard() } };
const bestand = (tekst = 'Datum;…') => new File([tekst], 'Creditcard_1.csv', { type: 'text/csv' });

async function kies(gebruiker: ReturnType<typeof userEvent.setup>) {
  await renderApp('/instellingen/creditcard');
  const invoer = await screen.findByLabelText('Creditcard-export (CSV)');
  await gebruiker.upload(invoer, bestand('inhoud van de export'));
}

describe('Creditcard-export', () => {
  it('toont eerst wat de import doet, en importeert pas na de klik met de sleutel', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/creditcard/voorbeeld': { json: voorbeeld() },
      '/api/creditcard/importeren': { json: { groep: 'w-1', toegevoegd: 1, gekoppeld: 1, ingedeeld: 0 } },
    });
    const gebruiker = userEvent.setup();
    await kies(gebruiker);
    const kaart = await screen.findByRole('region', { name: 'Wat de import doet' });
    expect(within(kaart).getByText(/3 regels van 1 september 2026 t\/m 29 september 2026/)).toBeInTheDocument();
    expect(within(kaart).getByRole('region', { name: 'Gekoppeld' })).toHaveTextContent(
      'Bestaand: 26 sep · Hoofdrekening',
    );
    expect(within(kaart).getByRole('region', { name: 'Nieuw' })).toHaveTextContent('NIEUWE WINKEL');
    expect(aanroepen.some((a) => a.pad === '/api/creditcard/importeren')).toBe(false);
    expect(JSON.parse(String(aanroepen.find((a) => a.pad === '/api/creditcard/voorbeeld')?.init?.body))).toEqual({
      inhoud: 'inhoud van de export',
    });

    await gebruiker.click(within(kaart).getByRole('button', { name: 'Importeer 1 boeking en koppel 1' }));
    await waitFor(() => expect(aanroepen.some((a) => a.pad === '/api/creditcard/importeren')).toBe(true));
    expect(JSON.parse(String(aanroepen.find((a) => a.pad === '/api/creditcard/importeren')?.init?.body))).toEqual({
      inhoud: 'inhoud van de export',
      sleutel: 'abc123',
    });
    expect(await screen.findByText(/1 boeking geïmporteerd, 1 gekoppeld/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
  });

  it('blokkeert importeren bij fouten in het bestand', async () => {
    mockFetch({
      ...basis,
      '/api/creditcard/voorbeeld': {
        json: voorbeeld({ fouten: ['Dit is geen creditcard-export van ING: de kolommen kloppen niet.'], sleutel: '' }),
      },
    });
    const gebruiker = userEvent.setup();
    await kies(gebruiker);
    expect(await screen.findByRole('alert')).toHaveTextContent(/geen creditcard-export/);
    expect(screen.getByRole('button', { name: /^Importeer/ })).toBeDisabled();
  });

  it('zegt het als alles er al staat', async () => {
    mockFetch({
      ...basis,
      '/api/creditcard/voorbeeld': { json: voorbeeld({ aanwezig: 3, nieuw: [], gekoppeld: [] }) },
    });
    const gebruiker = userEvent.setup();
    await kies(gebruiker);
    expect(await screen.findByText(/Alles staat er al/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Importeer/ })).toBeDisabled();
  });
});
