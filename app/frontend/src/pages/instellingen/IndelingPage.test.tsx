import { type Indeling, IndelingSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const rek = (id: string, naam: string, rol: Indeling['rekeningen'][number]['rol'], buitenBudget = false) => ({
  id,
  naam,
  rol,
  buitenBudget,
  saldo: 10_000,
});
const indeling = (): Indeling =>
  IndelingSchema.parse({
    bron: 'standaard',
    rekeningen: [
      rek('h', 'Hoofdrekening', 'betalen'),
      rek('b', 'Betaalrekening', 'betalen'),
      rek('buf', 'Buffer', 'sparen'),
      rek('kc', 'Creditcard', 'kaart'),
      rek('pp', 'PayPal', 'verborgen', true),
      rek('duo', 'DUO', 'automatisch', true),
    ],
  });

const basis = { '/api/dashboard': { json: maakDashboard() } };

describe('Rekeningen indelen', () => {
  it('toont elke rekening onder haar rol, met uitleg', async () => {
    mockFetch({ ...basis, '/api/indeling': { json: indeling() } });
    await renderApp('/instellingen/rekeningen');
    const betalen = await screen.findByRole('region', { name: 'Betalen' });
    expect(
      within(betalen)
        .getAllByRole('listitem')
        .map((li) => li.textContent?.split('€')[0]),
    ).toEqual(['Hoofdrekening', 'Betaalrekening']);
    expect(within(screen.getByRole('region', { name: 'Verborgen' })).getByText('PayPal')).toBeInTheDocument();
    expect(screen.getByText(/Je ziet nu de standaardindeling/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bewaar indeling' })).toBeDisabled();
  });

  it('verplaatst, wisselt de creditcard en bewaart alles in één keer', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/indeling': (init) => ({ json: init?.method === 'POST' ? { ...indeling(), bron: 'app' } : indeling() }),
    });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/rekeningen');
    await gebruiker.click(await screen.findByRole('button', { name: 'Betaalrekening omhoog' }));
    await gebruiker.selectOptions(screen.getByRole('combobox', { name: 'Rol van DUO' }), 'kaart');
    // Er is één creditcard: de vorige wordt automatisch.
    expect(within(screen.getByRole('region', { name: 'Creditcard' })).getByText('DUO')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Automatisch' })).getByText('Creditcard', { selector: 'p' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Nog niet bewaard.')).toBeInTheDocument();
    await gebruiker.click(screen.getByRole('button', { name: 'Bewaar indeling' }));
    await waitFor(() => expect(aanroepen.some((a) => a.init?.method === 'POST')).toBe(true));
    const verzoek = aanroepen.find((a) => a.init?.method === 'POST');
    expect(JSON.parse(String(verzoek?.init?.body))).toEqual({
      betalen: ['b', 'h'],
      potten: ['buf'],
      kaart: 'duo',
      verborgen: ['pp'],
    });
    expect(await screen.findByText(/Indeling bewaard/)).toBeInTheDocument();
  });

  it('zet niet-bewaarde wijzigingen terug met Herstel', async () => {
    mockFetch({ ...basis, '/api/indeling': { json: indeling() } });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/rekeningen');
    await gebruiker.selectOptions(await screen.findByRole('combobox', { name: 'Rol van Buffer' }), 'verborgen');
    await gebruiker.click(screen.getByRole('button', { name: 'Herstel' }));
    expect(within(screen.getByRole('region', { name: 'Spaarpotten' })).getByText('Buffer')).toBeInTheDocument();
  });
});
