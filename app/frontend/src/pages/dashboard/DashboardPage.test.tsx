import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakLijst, maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

// ECharts hoort niet in een jsdom-test thuis; de grafieken zelf testen we in opties.test.ts en de e2e-tests.
vi.mock('../../components/charts/EChartCanvas', () => ({
  default: ({ label }: { label: string }) => <div role="img" aria-label={label} data-testid="grafiek" />,
}));

describe('eenmalige transacties', () => {
  it('zegt bij het gemiddelde hoeveel eenmalige transacties niet meetellen, met een link', async () => {
    mockFetch({
      '/api/dashboard': {
        json: maakDashboard((d) => {
          d.kasstroom.samenvatting.eenmalig = 2;
          d.dezeMaand.tempo.eenmalig = 1;
        }),
      },
    });
    await renderApp('/');
    const kaart = (await screen.findByRole('region', { name: 'Kasstroom' })) as HTMLElement;
    expect(within(kaart).getByText('2 eenmalige transacties tellen niet mee in het gemiddelde.')).toBeInTheDocument();
    expect(within(kaart).getByRole('link', { name: 'Bekijk' })).toHaveAttribute('href', '/transacties?eenmalig=true');
    expect(screen.getByText('1 eenmalige transactie telt niet mee in het gemiddelde.')).toBeInTheDocument();
  });
});

describe('Dashboard', () => {
  it('toont eerst een laadtoestand en daarna de cijfers', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    expect(screen.getByText('Cijfers laden…')).toBeInTheDocument();
    expect(await screen.findByText('€ 3.990,00')).toBeInTheDocument();
    expect(screen.queryByText('Cijfers laden…')).not.toBeInTheDocument();
    expect(document.title).toBe('Fin OS');
  });

  it('begroet met de naam en toont de dag van vandaag', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    await screen.findByText('€ 3.990,00');
    const kop = screen.getByRole('heading', { level: 1 });
    expect(kop).toHaveTextContent(/^(Goedenacht|Goedemorgen|Goedemiddag|Goedenavond), Demo$/);
    expect(screen.getByText('woensdag 30 september · zo staat je geld ervoor')).toBeInTheDocument();
  });

  it('toont het nettovermogen met bezit en schuld', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'Nettovermogen' })) as HTMLElement;
    expect(within(kaart).getByText('−€ 110.000,00')).toBeInTheDocument();
    expect(within(kaart).getByText('Beleggen')).toBeInTheDocument();
    expect(within(kaart).getByText(/Vastgoed/)).toBeInTheDocument();
    expect(within(kaart).getByText(/Telt nog niet mee in je nettovermogen/)).toBeInTheDocument();
  });

  it('wisselt van periode en past het verschil aan', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    const gebruiker = userEvent.setup();
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'Op je rekeningen' })) as HTMLElement;
    expect(within(kaart).getByText(/sinds 30 jun/)).toHaveTextContent('+€ 920 sinds 30 jun');
    await gebruiker.click(within(kaart).getByRole('radio', { name: '1 maand' }));
    expect(within(kaart).getByText(/sinds 30 aug/)).toHaveTextContent('+€ 310 sinds 30 aug');
  });

  it('kan het verloop als tabel tonen en weer als grafiek', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    const gebruiker = userEvent.setup();
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'Op je rekeningen' })) as HTMLElement;
    expect(within(kaart).getByTestId('grafiek')).toBeInTheDocument();
    await gebruiker.click(within(kaart).getByRole('button', { name: 'Toon als tabel' }));
    expect(within(kaart).getByRole('table')).toBeInTheDocument();
    expect(within(kaart).queryByTestId('grafiek')).not.toBeInTheDocument();
    expect(within(kaart).getByRole('button', { name: 'Toon als tabel' })).toHaveAttribute('aria-pressed', 'true');
    await gebruiker.click(within(kaart).getByRole('button', { name: 'Toon als tabel' }));
    expect(within(kaart).getByTestId('grafiek')).toBeInTheDocument();
  });

  it('toont de maandcijfers met over in het groen', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'September tot nu toe' })) as HTMLElement;
    expect(within(kaart).getByText('€ 2.814')).toBeInTheDocument();
    expect(within(kaart).getByText('€ 2.569')).toBeInTheDocument();
    expect(within(kaart).getByText('+€ 245')).toHaveClass('text-in-ink');
    expect(within(kaart).getByText('Gemiddelde van 3 maanden')).toBeInTheDocument();
  });

  it('laat zonder gemiddelde geen gemiddelde-lijn in de legenda staan', async () => {
    mockFetch({
      '/api/dashboard': {
        json: maakDashboard((d) => {
          d.dezeMaand.tempo.gemiddelde = null;
          d.dezeMaand.tempo.gemiddeldeMaanden = 0;
        }),
      },
    });
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'September tot nu toe' })) as HTMLElement;
    expect(within(kaart).queryByText(/Gemiddelde van/)).not.toBeInTheDocument();
  });

  it('toont de kasstroom met het gemiddelde over', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'Kasstroom' })) as HTMLElement;
    expect(within(kaart).getByText('Gemiddeld over per maand')).toBeInTheDocument();
    expect(within(kaart).getByText(/1 van 2 maanden tekort/)).toBeInTheDocument();
  });

  it('laat een lege kasstroom uitleggen wat er komt, in plaats van een lege kaart', async () => {
    mockFetch({
      '/api/dashboard': {
        json: maakDashboard((d) => {
          d.kasstroom = {
            maanden: [],
            samenvatting: { volleMaanden: 0, gemiddeldOver: null, eenmalig: 0, maandenTekort: 0 },
          };
        }),
      },
    });
    await renderApp();
    expect(await screen.findByText('Nog geen maanden om te tonen')).toBeInTheDocument();
  });

  it('legt uit dat er nog geen rekeningen zijn, in plaats van 0 te tonen', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard((d) => (d.geldOpRekeningen = null)) } });
    await renderApp();
    expect(await screen.findByText('Nog geen rekeningen met transacties')).toBeInTheDocument();
  });

  it('toont de meldingen, met een link naar waar je het oplost', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    await renderApp();
    const kaart = (await screen.findByRole('region', { name: 'Aandacht' })) as HTMLElement;
    expect(within(kaart).getByText('3 transacties zonder categorie')).toBeInTheDocument();
    expect(within(kaart).getByText('Cijfers gecontroleerd')).toBeInTheDocument();
    expect(within(kaart).getByRole('link', { name: 'Naar transacties' })).toHaveAttribute('href', '/transacties');
  });

  describe('waar het heen gaat', () => {
    it('toont de grootste categorieën met het bedrag en het gemiddelde tot dezelfde dag', async () => {
      mockFetch({ '/api/dashboard': { json: maakDashboard() } });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Waar het heen gaat' })) as HTMLElement;
      const huur = within(kaart).getByRole('link', {
        name: /^Huur: € 1.100,00 deze maand, gemiddeld € 1.100,00 tot dezelfde dag\. Toon de transacties$/,
      });
      expect(decodeURIComponent(huur.getAttribute('href') ?? '')).toContain('categorie=["c-huur"]');
      expect(
        within(kaart).getByRole('link', { name: /^Boodschappen: € 420,00 deze maand, gemiddeld € 360,00/ }),
      ).toBeInTheDocument();
      expect(within(kaart).getByText('Verder', { exact: false })).toHaveTextContent('€ 969');
      expect(within(kaart).getByText(/tegenover een gewone maand tot dezelfde dag/)).toBeInTheDocument();
    });

    it('klikt door van binnen en uitgegeven deze maand naar precies die transacties', async () => {
      mockFetch({ '/api/dashboard': { json: maakDashboard() } });
      await renderApp();
      const uit = await screen.findByRole('link', { name: 'Uitgegeven: toon de transacties' });
      const adres = decodeURIComponent(uit.getAttribute('href') ?? '');
      expect(adres).toContain('soort=["uit"]');
      expect(adres).toContain('van=2026-09-01');
      expect(screen.getByRole('link', { name: 'Binnen: toon de transacties' })).toBeInTheDocument();
    });

    it('vergelijkt niet als er geen voorgaande volle maand is', async () => {
      mockFetch({
        '/api/dashboard': {
          json: maakDashboard((d) => {
            d.categorieen.gemiddeldeMaanden = 0;
            for (const r of d.categorieen.rijen) r.gemiddeld = null;
          }),
        },
      });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Waar het heen gaat' })) as HTMLElement;
      expect(within(kaart).queryByText(/tegenover een gewone maand/)).not.toBeInTheDocument();
      expect(
        within(kaart).getByRole('link', { name: /^Huur: € 1.100,00 deze maand\. Toon de transacties$/ }),
      ).toBeInTheDocument();
    });

    it('kan de categorieën als tabel tonen', async () => {
      mockFetch({ '/api/dashboard': { json: maakDashboard() } });
      const gebruiker = userEvent.setup();
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Waar het heen gaat' })) as HTMLElement;
      await gebruiker.click(within(kaart).getByRole('button', { name: 'Toon als tabel' }));
      const tabel = within(kaart).getByRole('table');
      expect(
        within(tabel).getByRole('columnheader', { name: /Gemiddeld tot dezelfde dag \(3 maanden\)/ }),
      ).toBeInTheDocument();
      expect(within(tabel).getByRole('cell', { name: 'Overig' })).toBeInTheDocument();
    });

    it('legt uit dat er nog geen uitgaven zijn', async () => {
      mockFetch({
        '/api/dashboard': {
          json: maakDashboard((d) => {
            d.categorieen.rijen = [];
            d.categorieen.overig = 0;
          }),
        },
      });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Waar het heen gaat' })) as HTMLElement;
      expect(within(kaart).getByText('Nog geen uitgaven deze maand')).toBeInTheDocument();
      expect(within(kaart).queryByRole('button', { name: 'Toon als tabel' })).not.toBeInTheDocument();
    });

    it('zegt hoeveel transacties nog te beoordelen zijn, en wijst de weg', async () => {
      mockFetch({ '/api/dashboard': { json: maakDashboard() } });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Waar het heen gaat' })) as HTMLElement;
      expect(within(kaart).getByText(/3 transacties nog te beoordelen/)).toBeInTheDocument();
      expect(within(kaart).getByRole('link', { name: 'Nakijken' })).toHaveAttribute('href', '/nakijken');
    });
  });

  describe('te beoordelen', () => {
    it('toont de laatste te beoordelen transacties en het totaal, met een link naar Nakijken', async () => {
      mockFetch({ '/api/dashboard': { json: maakDashboard() } });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Te beoordelen' })) as HTMLElement;
      const lijst = within(kaart).getByRole('list', { name: 'Te beoordelen transacties' });
      expect(within(lijst).getByText('Bol')).toBeInTheDocument();
      expect(within(lijst).getByText('Bakkerij De Graaf')).toBeInTheDocument();
      expect(within(kaart).getByRole('link', { name: /Alle 3/ })).toHaveAttribute('href', '/nakijken');
      expect(within(kaart).getByText(/En nog 1 transactie van de laatste drie maanden/)).toBeInTheDocument();
    });

    it('opent een transactie in het detailpaneel op de pagina Transacties', async () => {
      mockFetch({
        '/api/dashboard': { json: maakDashboard() },
        '/api/opties': { json: maakOpties() },
        '/api/transacties': { json: maakLijst([maakTransactie({ id: 't1', naam: 'Bol', bedrag: -2_350 })]) },
      });
      const gebruiker = userEvent.setup();
      const { router } = await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Te beoordelen' })) as HTMLElement;
      await gebruiker.click(within(kaart).getByRole('button', { name: /Bol, −€ 23,50/ }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/transacties'));
      expect(router.state.location.search).toMatchObject({ open: 't1' });
    });

    it('meldt dat alles is ingedeeld als er niets wacht', async () => {
      mockFetch({
        '/api/dashboard': {
          json: maakDashboard((d) => {
            d.teBeoordelen = { aantal: 0, recent: [] };
          }),
        },
      });
      await renderApp();
      const kaart = (await screen.findByRole('region', { name: 'Te beoordelen' })) as HTMLElement;
      expect(within(kaart).getByText('Alles is ingedeeld')).toBeInTheDocument();
      expect(within(kaart).queryByRole('link', { name: /Alle/ })).not.toBeInTheDocument();
    });
  });

  describe('bij een storing', () => {
    it('toont de fout van de server met een knop om opnieuw te proberen', async () => {
      let poging = 0;
      mockFetch({
        '/api/dashboard': () =>
          ++poging === 1 ? { status: 503, json: { fout: 'Nog aan het laden' } } : { json: maakDashboard() },
      });
      const gebruiker = userEvent.setup();
      await renderApp();
      expect(await screen.findByText('De cijfers konden niet worden geladen')).toBeInTheDocument();
      expect(screen.getByText('Nog aan het laden')).toBeInTheDocument();
      await gebruiker.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
      expect(await screen.findByText('€ 3.990,00')).toBeInTheDocument();
    });

    it('meldt dat de server niet bereikbaar is', async () => {
      mockFetch({ '/api/dashboard': 'netwerkfout' });
      await renderApp();
      expect(await screen.findByText('De server is niet bereikbaar.')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('houdt de oude cijfers vast en legt uit dat verversen mislukte', async () => {
      let ronde = 0;
      mockFetch({
        '/api/dashboard': () => (++ronde === 1 ? { json: maakDashboard() } : { status: 500, json: { fout: 'stuk' } }),
      });
      const { client } = await renderApp();
      expect(await screen.findByText('€ 3.990,00')).toBeInTheDocument();
      await client.refetchQueries();
      await waitFor(() => expect(screen.getByText(/Verversen mislukt\./)).toBeInTheDocument());
      // De cijfers van daarvoor blijven zichtbaar; er verdwijnt niets.
      expect(screen.getByText('€ 3.990,00')).toBeInTheDocument();
    });
  });
});
