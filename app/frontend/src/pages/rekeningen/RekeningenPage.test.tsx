import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakLijst, maakRekeningDetail, maakRekeningen, mockFetch, renderApp } from '../../test/hulp';

// ECharts hoort niet in een jsdom-test thuis; de grafieken zelf testen we in opties.test.ts en de e2e-tests.
vi.mock('../../components/charts/EChartCanvas', () => ({
  default: ({ label }: { label: string }) => <div role="img" aria-label={label} data-testid="grafiek" />,
}));

const dashboard = { '/api/dashboard': { json: maakDashboard() } };

describe('Rekeningen', () => {
  it('toont de rekeningen in groepen, met het saldo en het totaal per groep', async () => {
    mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
    await renderApp('/rekeningen');
    const betalen = await screen.findByRole('region', { name: 'Betalen' });
    expect(within(betalen).getByText('Hoofdrekening')).toBeInTheDocument();
    expect(within(betalen).getAllByText('€ 1.200,00')).toHaveLength(2);
    const schulden = screen.getByRole('region', { name: 'Leningen & kaarten' });
    expect(within(schulden).getAllByText('−€ 4.000,00')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1, name: 'Rekeningen' })).toBeInTheDocument();
    expect(document.title).toBe('Rekeningen · Fin OS');
  });

  it('vertelt bij elke rekening wanneer er voor het laatst geboekt is, en dat pensioen buiten budget staat', async () => {
    mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
    await renderApp('/rekeningen');
    const link = await screen.findByRole('link', { name: /Hoofdrekening/ });
    expect(link).toHaveTextContent('Laatste boeking 29 sep');
    expect(link).toHaveAttribute('href', '/rekeningen/rek-hoofd');
    expect(screen.getByRole('link', { name: /Pensioen/ })).toHaveTextContent('Buiten budget · Nog geen boekingen');
  });

  it('zwijgt in de lijst als een rekening klopt met de bank, en zegt het samengevat in het overzicht', async () => {
    mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
    await renderApp('/rekeningen');
    const hoofd = await screen.findByRole('link', { name: /Hoofdrekening/ });
    expect(within(hoofd).queryByText('Klopt met de bank')).not.toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Buffer/ })).queryByText(/de bank/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 gekoppelde rekening klopt met de bank/)).toBeInTheDocument();
    expect(screen.getByText(/3 rekeningen hebben geen banksaldo/)).toBeInTheDocument();
  });

  it('meldt een afwijking van de bank bij de rekening en in het overzicht', async () => {
    const afwijking = maakRekeningen((r) => {
      const hoofd = r.groepen[0]?.rekeningen[0];
      if (hoofd) hoofd.bank = { status: 'wijkt-af', bank: 121_250, verschil: 1_250 };
      r.bankControle = { gecontroleerd: 1, klopt: 0, wijktAf: 1 };
    });
    mockFetch({ ...dashboard, '/api/rekeningen': { json: afwijking } });
    await renderApp('/rekeningen');
    const hoofd = await screen.findByRole('link', { name: /Hoofdrekening/ });
    expect(within(hoofd).getByText('Wijkt af van de bank')).toBeInTheDocument();
    expect(screen.getByText('1 rekening wijkt af van de bank')).toBeInTheDocument();
  });

  it('zegt eerlijk dat er niets te vergelijken valt als geen enkele rekening een banksaldo heeft', async () => {
    const geen = maakRekeningen((r) => {
      for (const g of r.groepen) for (const x of g.rekeningen) x.bank = null;
      r.bankControle = { gecontroleerd: 0, klopt: 0, wijktAf: 0 };
    });
    mockFetch({ ...dashboard, '/api/rekeningen': { json: geen } });
    await renderApp('/rekeningen');
    expect(await screen.findByText('Geen saldo van de bank om mee te vergelijken')).toBeInTheDocument();
  });

  it('toont wat niet meetelt met de reden, en laat wat ontbreekt opvallen', async () => {
    const r = maakRekeningen((x) => {
      x.nietMee = [
        {
          naam: 'Vastgoed',
          bedrag: 21_000_000,
          reden: 'Schatting. Telt nog niet mee in je nettovermogen.',
          letOp: false,
        },
        { naam: 'Lening oom', bedrag: -50_000, reden: 'Geen rekening in Actual: dit ontbreekt.', letOp: true },
      ];
    });
    mockFetch({ ...dashboard, '/api/rekeningen': { json: r } });
    await renderApp('/rekeningen');
    const kaart = await screen.findByRole('region', { name: 'Telt niet mee' });
    expect(within(kaart).getAllByRole('listitem')).toHaveLength(2);
    expect(within(kaart).getByText(/dit ontbreekt/)).toHaveClass('text-warn-ink');
  });

  it('laat de kaart weg als alles meetelt', async () => {
    mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
    await renderApp('/rekeningen');
    await screen.findByRole('region', { name: 'Bezit en schuld' });
    expect(screen.queryByRole('region', { name: 'Telt niet mee' })).not.toBeInTheDocument();
  });

  it('toont bezit, schuld en netto', async () => {
    mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
    await renderApp('/rekeningen');
    const kaart = await screen.findByRole('region', { name: 'Bezit en schuld' });
    expect(within(kaart).getByText('€ 11.000,00')).toBeInTheDocument();
    expect(within(kaart).getByText('−€ 4.000,00')).toBeInTheDocument();
    expect(within(kaart).getByText('€ 7.000,00')).toBeInTheDocument();
  });

  describe('verloop', () => {
    it('toont het verloop van het nettovermogen en wisselt naar geld op rekeningen', async () => {
      mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
      const gebruiker = userEvent.setup();
      await renderApp('/rekeningen');
      const kaart = await screen.findByRole('region', { name: 'Nettovermogen' });
      expect(within(kaart).getByTestId('grafiek')).toBeInTheDocument();
      expect(within(kaart).getByText(/Eerder dan 22 augustus 2026 ontbreken rekeningen/)).toBeInTheDocument();
      await gebruiker.click(within(kaart).getByRole('radio', { name: 'Geld op rekeningen' }));
      expect(await screen.findByRole('region', { name: 'Geld op rekeningen' })).toBeInTheDocument();
    });

    it('bouwt zich nog op als het nettovermogen pas sinds kort compleet is, en verzint niets', async () => {
      const kort = maakRekeningen((r) => {
        r.verloop.netto = null;
        r.verloop.nettoVanaf = '2026-09-30';
      });
      mockFetch({ ...dashboard, '/api/rekeningen': { json: kort } });
      const gebruiker = userEvent.setup();
      await renderApp('/rekeningen');
      // Zonder verloop van het nettovermogen begint het scherm met wat wel bekend is.
      const geld = await screen.findByRole('region', { name: 'Geld op rekeningen' });
      await gebruiker.click(within(geld).getByRole('radio', { name: 'Nettovermogen' }));
      const kaart = await screen.findByRole('region', { name: 'Nettovermogen' });
      expect(within(kaart).getByText('Het verloop bouwt zich nog op')).toBeInTheDocument();
      expect(
        within(kaart).getByText(/pas vanaf 30 september 2026 voor alle rekeningen samen bekend/),
      ).toBeInTheDocument();
      expect(within(kaart).queryByTestId('grafiek')).not.toBeInTheDocument();
    });

    it('kan het verloop als tabel tonen', async () => {
      mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
      const gebruiker = userEvent.setup();
      await renderApp('/rekeningen');
      const kaart = await screen.findByRole('region', { name: 'Nettovermogen' });
      await gebruiker.click(within(kaart).getByRole('button', { name: 'Toon als tabel' }));
      expect(within(kaart).getByRole('table')).toBeInTheDocument();
      expect(within(kaart).getByRole('columnheader', { name: 'Nettovermogen' })).toBeInTheDocument();
    });
  });

  describe('toestanden', () => {
    it('toont eerst grijze blokken en daarna de rekeningen', async () => {
      mockFetch({ ...dashboard, '/api/rekeningen': { json: maakRekeningen() } });
      await renderApp('/rekeningen');
      expect(screen.getByText('Rekeningen laden…')).toBeInTheDocument();
      await screen.findByRole('region', { name: 'Betalen' });
      expect(screen.queryByText('Rekeningen laden…')).not.toBeInTheDocument();
    });

    it('toont een foutmelding met opnieuw proberen', async () => {
      let stuk = true;
      mockFetch({
        ...dashboard,
        '/api/rekeningen': () =>
          stuk ? { status: 503, json: { fout: 'Nog aan het laden' } } : { json: maakRekeningen() },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/rekeningen');
      expect(await screen.findByText('De rekeningen konden niet worden geladen')).toBeInTheDocument();
      stuk = false;
      await gebruiker.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
      expect(await screen.findByRole('region', { name: 'Betalen' })).toBeInTheDocument();
    });
  });
});

describe('Rekening', () => {
  const recent = { '/api/transacties': { json: maakLijst() } };

  it('toont het saldo, het verloop en de laatste transacties van één rekening', async () => {
    mockFetch({ ...dashboard, ...recent, '/api/rekeningen/rek-hoofd': { json: maakRekeningDetail() } });
    await renderApp('/rekeningen/rek-hoofd');
    expect(await screen.findByRole('heading', { level: 1, name: /Hoofdrekening/ })).toBeInTheDocument();
    expect(screen.getByText(/€ 1.200,00 · laatste boeking 29 sep/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Saldo' })).toBeInTheDocument();
    const lijst = await screen.findByRole('list', { name: 'Laatste transacties' });
    expect(within(lijst).getByText('Albert Heijn')).toBeInTheDocument();
    // Op de pagina van de rekening is de rekeningnaam in elke regel overbodig.
    expect(within(lijst).queryByText('Hoofdrekening')).not.toBeInTheDocument();
    expect(document.title).toBe('Hoofdrekening · Fin OS');
  });

  it('vraagt alleen de transacties van deze rekening', async () => {
    const { aanroepen } = mockFetch({
      ...dashboard,
      ...recent,
      '/api/rekeningen/rek-hoofd': { json: maakRekeningDetail() },
    });
    await renderApp('/rekeningen/rek-hoofd');
    await screen.findByRole('list', { name: 'Laatste transacties' });
    expect(aanroepen.map((a) => a.pad)).toContain('/api/transacties?rekening=rek-hoofd&limit=12');
  });

  it('legt uit dat het saldo klopt met de bank', async () => {
    mockFetch({ ...dashboard, ...recent, '/api/rekeningen/rek-hoofd': { json: maakRekeningDetail() } });
    await renderApp('/rekeningen/rek-hoofd');
    const kaart = await screen.findByRole('region', { name: 'Klopt het met de bank?' });
    expect(within(kaart).getByText('Klopt met de bank')).toBeInTheDocument();
    expect(within(kaart).getByText('De bank meldt')).toBeInTheDocument();
    expect(within(kaart).getByText('Wij tellen op')).toBeInTheDocument();
    expect(within(kaart).getByText(/Elke transactie tot en met die sync is verwerkt/)).toBeInTheDocument();
    expect(within(kaart).queryByText('Verschil')).not.toBeInTheDocument();
  });

  it('toont bij een afwijking het verschil en wat je eraan kunt doen', async () => {
    const detail = maakRekeningDetail((d) => {
      d.rekening.bank = { status: 'wijkt-af', bank: 121_250, verschil: 1_250 };
    });
    mockFetch({ ...dashboard, ...recent, '/api/rekeningen/rek-hoofd': { json: detail } });
    await renderApp('/rekeningen/rek-hoofd');
    const kaart = await screen.findByRole('region', { name: 'Klopt het met de bank?' });
    expect(within(kaart).getByText('Wijkt af van de bank')).toBeInTheDocument();
    expect(within(kaart).getByText('Verschil')).toBeInTheDocument();
    expect(within(kaart).getByText('+€ 12,50')).toBeInTheDocument();
    expect(within(kaart).getByText(/Vergelijk de laatste transacties met je bankapp/)).toBeInTheDocument();
  });

  it('zegt bij een rekening zonder bankkoppeling dat er niets te vergelijken valt', async () => {
    const detail = maakRekeningDetail((d) => {
      d.rekening.bank = null;
    });
    mockFetch({ ...dashboard, ...recent, '/api/rekeningen/rek-hoofd': { json: detail } });
    await renderApp('/rekeningen/rek-hoofd');
    expect(await screen.findByText(/geen bankkoppeling, dus er is geen saldo van de bank/)).toBeInTheDocument();
  });

  it('toont een lege toestand voor een rekening zonder boekingen', async () => {
    const detail = maakRekeningDetail((d) => {
      d.verloop = null;
      d.rekening.laatsteBoeking = null;
      d.rekening.aantalBoekingen = 0;
    });
    mockFetch({
      ...dashboard,
      '/api/rekeningen/rek-hoofd': { json: detail },
      '/api/transacties': { json: maakLijst([]) },
    });
    await renderApp('/rekeningen/rek-hoofd');
    expect(await screen.findByText('Nog geen transacties op deze rekening')).toBeInTheDocument();
    expect(await screen.findByText('Er staat nog niets op deze rekening.')).toBeInTheDocument();
  });

  it('zegt dat een rekening niet bestaat, zonder het opnieuw te proberen', async () => {
    const { aanroepen } = mockFetch({
      ...dashboard,
      '/api/rekeningen/weg': { status: 404, json: { fout: 'Rekening niet gevonden' } },
    });
    await renderApp('/rekeningen/weg');
    expect(await screen.findByText('Deze rekening bestaat niet')).toBeInTheDocument();
    expect(aanroepen.filter((a) => a.pad === '/api/rekeningen/weg')).toHaveLength(1);
  });

  it('brengt je met de terugknop naar alle rekeningen', async () => {
    mockFetch({ ...dashboard, ...recent, '/api/rekeningen/rek-hoofd': { json: maakRekeningDetail() } });
    await renderApp('/rekeningen/rek-hoofd');
    expect(await screen.findByRole('link', { name: 'Alle rekeningen' })).toHaveAttribute('href', '/rekeningen');
  });
});
