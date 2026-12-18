import type { WijzigingGroep } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakOpties, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const groep = (extra: Partial<WijzigingGroep> = {}): WijzigingGroep => ({
  id: 'w-1',
  tijd: '2026-03-15T10:30:00.000Z',
  omschrijving: 'Albert Heijn naar Huur',
  aantal: 1,
  regel: null,
  teruggedraaid: null,
  ...extra,
});

const basis = {
  '/api/dashboard': { json: maakDashboard() },
  '/api/opties': { json: maakOpties() },
};

describe('recente wijzigingen', () => {
  it('toont de laatste wijzigingen en draait er één terug, ook als de melding allang weg is', async () => {
    let terug = false;
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/wijzigingen': () => ({
        json: {
          groepen: [
            groep(terug ? { teruggedraaid: '2026-03-15T10:35:00.000Z' } : {}),
            groep({
              id: 'w-0',
              omschrijving: 'Regel "bakker" naar Boodschappen',
              teruggedraaid: '2026-03-15T09:00:00.000Z',
            }),
          ],
        },
      }),
      '/api/wijzigingen/w-1/terugdraaien': () => {
        terug = true;
        return { json: { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false } };
      },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(screen.getByRole('button', { name: 'Recente wijzigingen' }));
    const paneel = await screen.findByRole('dialog', { name: 'Recente wijzigingen' });
    expect(await within(paneel).findByText('Albert Heijn naar Huur')).toBeInTheDocument();
    // Wat al is teruggedraaid, kan niet nog eens.
    expect(within(paneel).getByText('Regel "bakker" naar Boodschappen')).toBeInTheDocument();
    expect(within(paneel).getAllByRole('button', { name: /terugdraaien$/ })).toHaveLength(1);

    await gebruiker.click(within(paneel).getByRole('button', { name: 'Albert Heijn naar Huur terugdraaien' }));
    await waitFor(() =>
      expect(
        aanroepen.find((a) => a.pad === '/api/wijzigingen/w-1/terugdraaien' && a.init?.method === 'POST'),
      ).toBeDefined(),
    );
    expect(await screen.findByText('Teruggedraaid.')).toBeInTheDocument();
    await waitFor(() => expect(within(paneel).queryAllByRole('button', { name: /terugdraaien$/ })).toHaveLength(0));
    expect(within(paneel).getAllByText(/^Teruggedraaid /)).toHaveLength(2);
  });

  it('zegt het eerlijk als er nog niets is gewijzigd', async () => {
    mockFetch({ ...basis, '/api/wijzigingen': { json: { groepen: [] } } });
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(screen.getByRole('button', { name: 'Recente wijzigingen' }));
    expect(await screen.findByText('Nog geen wijzigingen via de app.')).toBeInTheDocument();
  });

  it('meldt het als terugdraaien niet lukt en laat de knop staan', async () => {
    mockFetch({
      ...basis,
      '/api/wijzigingen': { json: { groepen: [groep()] } },
      '/api/wijzigingen/w-1/terugdraaien': { status: 409, json: { fout: 'Deze wijziging is al teruggedraaid.' } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(screen.getByRole('button', { name: 'Recente wijzigingen' }));
    await gebruiker.click(await screen.findByRole('button', { name: 'Albert Heijn naar Huur terugdraaien' }));
    expect(await screen.findByText(/^Terugdraaien mislukt\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Albert Heijn naar Huur terugdraaien' })).toBeEnabled();
  });
});
