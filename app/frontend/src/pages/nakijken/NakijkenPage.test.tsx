import { type Nakijken, NakijkenSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

type Aanroep = { pad: string; init?: RequestInit };
const postNaar = (aanroepen: Aanroep[], pad: string) =>
  aanroepen.find((a) => a.pad === pad && a.init?.method === 'POST');

const leeg = { categorieId: null, categorie: null, groep: null, soort: 'geen' as const };

function maakNakijken(wijzig: (n: Nakijken) => void = () => {}): Nakijken {
  const n: Nakijken = {
    periode: 'recent',
    sinds: '2025-10-01',
    totaal: 2,
    items: [
      {
        transactie: maakTransactie({ id: 'tx-1', naam: 'Jumbo', bedrag: -1_240, ...leeg }),
        lokaal: { categorieId: 'c-eten', categorie: 'Boodschappen', keer: 8, van: 9 },
      },
      { transactie: maakTransactie({ id: 'tx-2', naam: 'J. de Vries', bedrag: -5_000, ...leeg }), lokaal: null },
    ],
  };
  wijzig(n);
  return NakijkenSchema.parse(n);
}

describe('Nakijken', () => {
  it('toont wat nog een categorie nodig heeft, met het voorstel uit de eigen geschiedenis', async () => {
    mockFetch({ '/api/nakijken': { json: maakNakijken() }, '/api/opties': { json: maakOpties() } });
    await renderApp('/nakijken');
    const kaart = (await screen.findByRole('region', { name: '2 transacties' })) as HTMLElement;
    const lijst = within(kaart).getByRole('list', { name: 'Te beoordelen transacties' });
    expect(within(lijst).getAllByRole('listitem')).toHaveLength(2);
    expect(within(lijst).getByText(/8 van de 9 keer ingedeeld als/)).toBeInTheDocument();
    expect(within(kaart).getByText(/1 met een voorstel uit je eigen geschiedenis/)).toBeInTheDocument();
  });

  it('neemt een voorstel over via het gewone indelen', async () => {
    const { aanroepen } = mockFetch({
      '/api/nakijken': { json: maakNakijken() },
      '/api/opties': { json: maakOpties() },
      '/api/categoriseer': { json: { groep: 'w-1', aantal: 1, ongewijzigd: 0 } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/nakijken');
    await gebruiker.click(await screen.findByRole('button', { name: 'Deel Jumbo in als Boodschappen' }));
    await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
    expect(JSON.parse(String(postNaar(aanroepen, '/api/categoriseer')?.init?.body))).toEqual({
      ids: ['tx-1'],
      categorie: 'c-eten',
    });
    expect(await screen.findByText('1 transactie ingedeeld als Boodschappen')).toBeInTheDocument();
  });

  it('wisselt naar alle jaren en meldt als alles is ingedeeld', async () => {
    const { aanroepen } = mockFetch({
      '/api/nakijken?periode=recent': {
        json: maakNakijken((n) => {
          n.items = [];
          n.totaal = 0;
        }),
      },
      '/api/nakijken?periode=alles': {
        json: maakNakijken((n) => {
          n.periode = 'alles';
          n.sinds = null;
        }),
      },
      '/api/opties': { json: maakOpties() },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/nakijken');
    expect(await screen.findByText('Alles is ingedeeld')).toBeInTheDocument();
    await gebruiker.click(screen.getByRole('radio', { name: 'Alles' }));
    expect(await screen.findByText(/Alle jaren/)).toBeInTheDocument();
    expect(aanroepen.some((a) => a.pad === '/api/nakijken?periode=alles')).toBe(true);
  });
});
