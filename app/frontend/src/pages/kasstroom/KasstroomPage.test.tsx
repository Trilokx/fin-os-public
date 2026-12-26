import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakKasstroom, mockFetch, renderApp } from '../../test/hulp';
import { aantalVoor, vraagVoor } from './zoek';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const kasstroomVragen = (aanroepen: Array<{ pad: string }>) =>
  aanroepen.filter((a) => a.pad.startsWith('/api/kasstroom')).map((a) => new URL(a.pad, 'http://x').searchParams);

describe('vraag voor een bereik', () => {
  it('rekent terug vanaf deze maand, per maand, kwartaal of jaar', () => {
    const nu = new Date('2026-09-15T12:00:00Z');
    expect(vraagVoor('maand', 12, nu)).toEqual({ per: 'maand', van: '2025-10', tot: '2026-09' });
    expect(vraagVoor('kwartaal', 8, nu)).toEqual({ per: 'kwartaal', van: '2024-12', tot: '2026-09' });
    expect(vraagVoor('jaar', 5, nu)).toEqual({ per: 'jaar', van: '2022-09', tot: '2026-09' });
  });

  it('valt terug op het standaardaantal bij een aantal dat niet bij de indeling hoort', () => {
    expect(aantalVoor('maand', 7)).toBe(12);
    expect(aantalVoor('kwartaal', 4)).toBe(4);
    expect(aantalVoor('jaar', undefined)).toBe(5);
  });
});

describe('Kasstroom', () => {
  it('toont het hele bereik: binnen, uit, over, spaarquote en het gemiddelde', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() }, '/api/kasstroom': { json: maakKasstroom() } });
    await renderApp('/kasstroom');
    const kaart = await screen.findByRole('region', { name: 'Hele bereik' });
    expect(within(kaart).getByText('in de afgelopen 3 maanden (juli 2026 – september 2026)')).toBeInTheDocument();
    expect(within(kaart).getByText('Over')).toBeInTheDocument();
    expect(within(kaart).getByText('34,5%')).toBeInTheDocument();
    expect(within(kaart).getByText(/1 volledige maand/)).toBeInTheDocument();
    expect(within(kaart).getByText(/1 transactie telt hier nog niet mee/)).toBeInTheDocument();
    expect(document.title).toBe('Kasstroom · Fin OS');
  });

  it('klikt door van een categorie naar precies die transacties', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() }, '/api/kasstroom': { json: maakKasstroom() } });
    const gebruiker = userEvent.setup();
    await renderApp('/kasstroom');
    const kaart = await screen.findByRole('region', { name: 'Uitgaven per groep' });
    const groep = within(kaart).getByRole('button', { name: /Vaste lasten/ });
    expect(groep).toHaveAttribute('aria-expanded', 'false');
    await gebruiker.click(groep);
    expect(groep).toHaveAttribute('aria-expanded', 'true');
    const link = within(kaart).getByRole('link', { name: /^Huur: .* Toon de transacties$/ });
    const adres = new URL(link.getAttribute('href') ?? '', 'http://x');
    expect(adres.pathname).toMatch(/\/transacties$/);
    expect(adres.searchParams.get('van')).toContain('2026-07-01');
    expect(adres.searchParams.get('tot')).toContain('2026-09-30');
    expect(adres.searchParams.get('categorie')).toContain('c-huur');
  });

  it('wisselt naar kwartalen en een ander bereik, en vraagt de server om precies dat', async () => {
    const { aanroepen } = mockFetch({
      '/api/dashboard': { json: maakDashboard() },
      '/api/kasstroom': { json: maakKasstroom() },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/kasstroom');
    await screen.findByRole('region', { name: 'Hele bereik' });
    expect(kasstroomVragen(aanroepen)[0]?.get('per')).toBe('maand');
    await gebruiker.click(screen.getByRole('radio', { name: 'Kwartaal' }));
    await waitFor(() => expect(kasstroomVragen(aanroepen).at(-1)?.get('per')).toBe('kwartaal'));
    await gebruiker.click(screen.getByRole('radio', { name: '4 kwartalen' }));
    await waitFor(() => {
      const laatste = kasstroomVragen(aanroepen).at(-1);
      expect(laatste?.get('per')).toBe('kwartaal');
      expect(laatste?.get('van')).not.toBe(kasstroomVragen(aanroepen).at(-2)?.get('van'));
    });
  });

  it('licht een periode uit via de tabel en vraagt de verdeling van die periode op', async () => {
    const { aanroepen } = mockFetch({
      '/api/dashboard': { json: maakDashboard() },
      '/api/kasstroom': { json: maakKasstroom() },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/kasstroom');
    const perioden = await screen.findByRole('region', { name: 'Binnen en uit' });
    await gebruiker.click(within(perioden).getByRole('button', { name: 'Toon als tabel' }));
    await gebruiker.click(within(perioden).getByRole('button', { name: 'augustus 2026' }));
    expect(await screen.findByRole('region', { name: 'augustus 2026' })).toBeInTheDocument();
    await waitFor(() =>
      expect(kasstroomVragen(aanroepen).some((v) => v.get('van') === '2026-08' && v.get('tot') === '2026-08')).toBe(
        true,
      ),
    );
    await gebruiker.click(screen.getByRole('button', { name: 'Toon hele bereik' }));
    expect(await screen.findByRole('region', { name: 'Hele bereik' })).toBeInTheDocument();
  });

  it('laat de sankey ook als tabel lezen', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() }, '/api/kasstroom': { json: maakKasstroom() } });
    const gebruiker = userEvent.setup();
    await renderApp('/kasstroom');
    const kaart = await screen.findByRole('region', { name: 'Van inkomen naar bestemming' });
    await gebruiker.click(within(kaart).getByRole('button', { name: 'Lees als tabel' }));
    const tabel = within(kaart).getByRole('table');
    expect(within(tabel).getAllByRole('row')).toHaveLength(5);
    expect(within(tabel).getByText('Vaste lasten')).toBeInTheDocument();
  });

  it('legt uit wat er komt als er nog niets is, en meldt een fout met opnieuw proberen', async () => {
    mockFetch({
      '/api/dashboard': { json: maakDashboard() },
      '/api/kasstroom': {
        json: maakKasstroom((k) => {
          k.eersteMaand = null;
          k.van = null;
          k.tot = null;
          k.perioden = [];
        }),
      },
    });
    await renderApp('/kasstroom');
    expect(await screen.findByText('Nog geen transacties om te tonen')).toBeInTheDocument();
  });

  it('meldt een fout met opnieuw proberen', async () => {
    mockFetch({
      '/api/dashboard': { json: maakDashboard() },
      '/api/kasstroom': { status: 503, json: { fout: 'Nog aan het laden' } },
    });
    await renderApp('/kasstroom');
    expect(await screen.findByText('De kasstroom kon niet worden geladen', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opnieuw proberen' })).toBeInTheDocument();
  });
});

describe('Vooruitblik', () => {
  it('toont het laagste punt de komende 30 dagen en waar het uit bestaat', async () => {
    mockFetch({
      '/api/dashboard': { json: maakDashboard() },
      '/api/kasstroom': { json: maakKasstroom() },
      '/api/vooruitblik': {
        json: {
          vandaag: '2026-09-30',
          gewoneMaand: { in: 300_000, uit: 250_000, over: 50_000, maanden: 6 },
          betaal: {
            nu: 80_000,
            laagste: -12_000,
            laagsteOp: '2026-10-23',
            over30: 150_000,
            vastIn: 300_000,
            vastUit: 160_000,
            gewoneUitgaven: 70_000,
            posten: 9,
          },
        },
      },
    });
    await renderApp('/kasstroom');
    const kaart = await screen.findByRole('region', { name: 'Vooruitblik: komende 30 dagen' });
    expect(within(kaart).getByText('Laagste punt, 23 oktober 2026')).toHaveClass('text-warn-ink');
    expect(within(kaart).getByText(/9 vaste posten/)).toBeInTheDocument();
    expect(within(kaart).getByText(/Een gewone maand \(6 maanden gemiddeld/)).toBeInTheDocument();
  });
});
