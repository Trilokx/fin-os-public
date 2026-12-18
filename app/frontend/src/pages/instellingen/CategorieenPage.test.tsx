import { type CategorieOmzetting, CategorieOmzettingSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakOpties, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const voorstel = (extra: Partial<CategorieOmzetting> = {}): CategorieOmzetting =>
  CategorieOmzettingSchema.parse({
    klaar: false,
    voor: { categorieen: 73, groepen: 6 },
    na: { categorieen: 45, groepen: 14 },
    groepen: [
      {
        naam: 'Boodschappen & eten',
        telt: 'uitgave',
        categorieen: [
          {
            naam: 'Boodschappen',
            van: [
              { naam: 'Noodzakelijke uitgaven/Supermarkt', transacties: 300 },
              { naam: 'Noodzakelijke uitgaven/Bakker', transacties: 1 },
            ],
          },
        ],
      },
      {
        naam: 'Sparen & vermogen',
        telt: 'vermogen',
        categorieen: [{ naam: 'Sparen', van: [{ naam: 'Vermogensopbouw/Sparen', transacties: 12 }] }],
      },
    ],
    gevolgen: {
      samengevoegd: 28,
      hernoemd: 37,
      transactiesVerplaatst: 305,
      regelsOmgezet: 47,
      begrotingenOpgeteld: 185,
      uitgavenPerMaand: { nu: 250_000, na: 261_750 },
      teltAnders: [{ naam: 'Vermogensopbouw/Reizen', van: 'geen uitgave', naar: 'uitgave', perMaand: 15_000 }],
    },
    fouten: [],
    sleutel: 'abc',
    ...extra,
  });

const basis = { '/api/dashboard': { json: maakDashboard() } };

describe('Categorieën', () => {
  it('toont wat er verandert, de nieuwe indeling en dat uitvoeren pas na akkoord gebeurt', async () => {
    mockFetch({ ...basis, '/api/categorieen/voorstel': { json: voorstel() } });
    await renderApp('/instellingen/categorieen');
    const gevolgen = await screen.findByRole('region', { name: 'Wat er verandert' });
    expect(within(gevolgen).getByText('73 categorieën in 6 groepen worden 45 in 14.')).toBeInTheDocument();
    expect(within(gevolgen).getByText('305')).toBeInTheDocument();
    expect(within(gevolgen).getByText(/Vermogensopbouw\/Reizen: geen uitgave → uitgave/)).toBeInTheDocument();
    expect(within(gevolgen).getByText(/vooraf komt er een herstelpunt/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Zet om|Omzetten/ })).not.toBeInTheDocument();
    const groep = screen.getByRole('region', { name: 'Boodschappen & eten' });
    expect(
      within(groep).getByText(/Supermarkt \(300 transacties\) \+ Noodzakelijke uitgaven\/Bakker \(1 transactie\)/),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Sparen & vermogen' })).getByText('Vermogen, geen uitgave'),
    ).toBeInTheDocument();
  });

  it('zegt eerlijk als het voorstel niet past, en als het al is uitgevoerd', async () => {
    mockFetch({
      ...basis,
      '/api/categorieen/voorstel': { json: voorstel({ fouten: ['"X/Y" staat niet in het voorstel.'], sleutel: '' }) },
    });
    await renderApp('/instellingen/categorieen');
    expect(await screen.findByRole('alert')).toHaveTextContent('"X/Y" staat niet in het voorstel.');
  });

  it('toont na het omzetten je huidige categorieën per groep, zonder het oude voorstel', async () => {
    mockFetch({
      ...basis,
      '/api/categorieen/voorstel': { json: voorstel({ klaar: true, sleutel: '' }) },
      '/api/opties': { json: maakOpties() },
    });
    await renderApp('/instellingen/categorieen');
    const groep = await screen.findByRole('region', { name: 'Wonen' });
    expect(within(groep).getByText('Huur')).toBeInTheDocument();
    expect(screen.queryByText(/Supermarkt \(300/)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Categorie toevoegen' })).toBeInTheDocument();
  });

  it('voegt een categorie toe in een nieuwe groep, met ongedaan maken', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/categorieen/voorstel': { json: voorstel({ klaar: true, sleutel: '' }) },
      '/api/opties': { json: maakOpties() },
      '/api/categorieen': {
        json: { groep: 'w-9', id: 'c-verz', naam: 'Verzekeringen', groepNaam: 'Verzekeringen', groepNieuw: true },
      },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/categorieen');
    const kaart = (await screen.findByRole('region', { name: 'Categorie toevoegen' })) as HTMLElement;
    const knop = within(kaart).getByRole('button', { name: 'Toevoegen' });
    expect(knop).toBeDisabled();
    await gebruiker.type(within(kaart).getByLabelText('Naam'), 'Verzekeringen');
    await gebruiker.selectOptions(within(kaart).getByLabelText('Groep'), 'Nieuwe groep…');
    await gebruiker.type(within(kaart).getByLabelText('Naam van de nieuwe groep'), 'Verzekeringen');
    expect(within(kaart).queryByRole('option', { name: 'Inkomen' })).not.toBeInTheDocument();
    await gebruiker.click(knop);
    await waitFor(() =>
      expect(aanroepen.some((x) => x.pad === '/api/categorieen' && x.init?.method === 'POST')).toBe(true),
    );
    const post = aanroepen.find((x) => x.pad === '/api/categorieen' && x.init?.method === 'POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ naam: 'Verzekeringen', groep: 'Verzekeringen' });
    expect(
      await screen.findByText('"Verzekeringen" toegevoegd in de nieuwe groep "Verzekeringen"'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
  });

  it('voegt een categorie samen na te tonen wat eraan hangt, met ongedaan maken', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/categorieen/voorstel': { json: voorstel({ klaar: true, sleutel: '' }) },
      '/api/opties': { json: maakOpties() },
      '/api/categorieen/c-huur/gebruik': {
        json: { id: 'c-huur', naam: 'Huur', transacties: 12, regels: 1, begroteMaanden: 3 },
      },
      '/api/categorieen/c-huur/samenvoegen': { json: { groep: 'w-7', transacties: 12, regels: 1 } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen/categorieen');
    await gebruiker.click(await screen.findByRole('button', { name: 'Huur samenvoegen met een andere categorie' }));
    expect(await screen.findByText(/Op "Huur" staan 12 transacties en 1 regel/)).toBeInTheDocument();
    expect(screen.getByText(/In 3 maanden staat een budget/)).toBeInTheDocument();
    const keuze = screen.getByLabelText('Samenvoegen met') as HTMLSelectElement;
    expect([...keuze.options].some((o) => o.textContent?.startsWith('Salaris'))).toBe(false);
    await gebruiker.selectOptions(keuze, 'c-eten');
    await gebruiker.click(screen.getByRole('button', { name: 'Samenvoegen' }));
    await waitFor(() =>
      expect(aanroepen.some((a) => a.pad === '/api/categorieen/c-huur/samenvoegen' && a.init?.method === 'POST')).toBe(
        true,
      ),
    );
    const post = aanroepen.find((a) => a.pad === '/api/categorieen/c-huur/samenvoegen');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ naar: 'c-eten' });
    expect(
      await screen.findByText(/"Huur" samengevoegd met "Boodschappen": 12 transacties en 1 regel verplaatst/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
  });
});
