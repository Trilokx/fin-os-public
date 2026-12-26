import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, maakOpties, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const gezond = { '/api/dashboard': { json: maakDashboard() } };
const menu = () => screen.getByRole('navigation', { name: 'Overzicht' });

describe('menu', () => {
  it('toont alle pagina’s in het menu en markeert de huidige', async () => {
    mockFetch(gezond);
    await renderApp('/');
    expect(within(menu()).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu()).getByRole('link', { name: 'Rekeningen' })).not.toHaveAttribute('aria-current');
    const plannen = screen.getByRole('navigation', { name: 'Plannen' });
    for (const naam of ['Budget', 'Terugkerend', 'Doelen', 'Rapporten']) {
      expect(within(plannen).getByRole('link', { name: naam })).toBeInTheDocument();
    }
    // Advies is optioneel en staat pas in het menu als je ervoor kiest.
    expect(within(plannen).queryByRole('link', { name: 'Advies' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Beheer' })).getByRole('link', { name: 'Instellingen' }),
    ).toBeInTheDocument();
  });

  it('gaat naar een andere pagina en verplaatst de focus naar de inhoud', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    await renderApp('/');
    const plannen = screen.getByRole('navigation', { name: 'Plannen' });
    await gebruiker.click(within(plannen).getByRole('link', { name: 'Doelen' }));
    expect(within(plannen).getByRole('link', { name: 'Doelen' })).toHaveAttribute('aria-current', 'page');
    expect(document.title).toBe('Doelen · Fin OS');
    await waitFor(() => expect(document.getElementById('main')).toHaveFocus());
  });

  it('toont een nette pagina bij een adres dat niet bestaat', async () => {
    mockFetch(gezond);
    await renderApp('/bestaat-niet');
    expect(await screen.findByText('Deze pagina bestaat niet')).toBeInTheDocument();
  });

  it('heeft een link om direct naar de inhoud te springen', async () => {
    mockFetch(gezond);
    await renderApp('/');
    expect(screen.getByRole('link', { name: 'Ga naar de inhoud' })).toHaveAttribute('href', '#main');
  });
});

describe('teller bij Nakijken', () => {
  const linkNakijken = () =>
    within(screen.getByRole('navigation', { name: 'Overzicht' })).getByRole('link', { name: /Nakijken/ });

  it('toont hoeveel transacties nog een categorie nodig hebben, en zegt het ook in woorden', async () => {
    mockFetch(gezond);
    await renderApp('/');
    await waitFor(() => expect(linkNakijken()).toHaveTextContent('3'));
    expect(linkNakijken()).toHaveTextContent(/, 3 te beoordelen/);
  });

  it('zwijgt als er niets te beoordelen is', async () => {
    mockFetch({
      '/api/dashboard': {
        json: maakDashboard((d) => {
          d.teBeoordelen = { aantal: 0, recent: [] };
        }),
      },
    });
    await renderApp('/');
    await screen.findByText('€ 3.990,00');
    expect(linkNakijken()).toHaveAccessibleName('Nakijken');
    expect(linkNakijken()).not.toHaveTextContent(/te beoordelen/);
  });
});

describe('zoek- en commandobalk', () => {
  it('opent met Ctrl K, filtert, en gaat met Enter naar de pagina', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    const { router } = await renderApp('/');
    await gebruiker.keyboard('{Control>}k{/Control}');
    const dialoog = await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    expect(within(dialoog).getByRole('option', { name: /Dashboard/ })).toBeInTheDocument();
    await gebruiker.keyboard('budg');
    expect(within(dialoog).getByRole('option', { name: /Budget/ })).toBeInTheDocument();
    expect(within(dialoog).queryByRole('option', { name: /Rekeningen/ })).not.toBeInTheDocument();
    await gebruiker.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/budget'));
    expect(screen.queryByRole('dialog', { name: 'Zoeken en acties' })).not.toBeInTheDocument();
  });

  it('sluit met Escape', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.keyboard('{Control>}k{/Control}');
    await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    await gebruiker.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Zoeken en acties' })).not.toBeInTheDocument());
  });

  it('opent ook met de zoekknop en zegt eerlijk dat er niets gevonden is', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(screen.getByRole('button', { name: /Zoek een pagina of actie/ }));
    await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    // Eén letter: nog geen zoekopdracht in transacties.
    await gebruiker.keyboard('ẍ');
    expect(screen.getByText('Niets gevonden.')).toBeInTheDocument();
  });

  it('vindt ook rekeningen en categorieën, en gaat erheen', async () => {
    mockFetch({ ...gezond, '/api/opties': { json: maakOpties() } });
    const gebruiker = userEvent.setup();
    const { router } = await renderApp('/');
    await gebruiker.keyboard('{Control>}k{/Control}');
    const dialoog = await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    await gebruiker.keyboard('huur');
    const categorie = await within(dialoog).findByRole('option', { name: /Huur/ });
    await gebruiker.click(categorie);
    await waitFor(() => expect(router.state.location.pathname).toBe('/transacties'));
    expect(router.state.location.search).toMatchObject({ categorie: ['c-huur'] });
    await gebruiker.keyboard('{Control>}k{/Control}');
    const opnieuw = await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    await gebruiker.keyboard('hoofdrek');
    await gebruiker.click(await within(opnieuw).findByRole('option', { name: /^Hoofdrekening/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/rekeningen/rek-hoofd'));
  });

  it('zoekt met een woord meteen in de transacties', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    const { router } = await renderApp('/');
    await gebruiker.keyboard('{Control>}k{/Control}');
    const dialoog = await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    await gebruiker.keyboard('albert heijn');
    const optie = within(dialoog).getByRole('option', { name: /Zoek “albert heijn” in transacties/ });
    await gebruiker.click(optie);
    await waitFor(() => expect(router.state.location.pathname).toBe('/transacties'));
    expect(router.state.location.search).toMatchObject({ q: 'albert heijn' });
  });

  it('wisselt het thema als actie', async () => {
    mockFetch(gezond);
    document.documentElement.dataset.theme = 'light';
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.keyboard('{Control>}k{/Control}');
    await screen.findByRole('dialog', { name: 'Zoeken en acties' });
    await gebruiker.keyboard('donker');
    await gebruiker.keyboard('{Enter}');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('weergave', () => {
  it('wisselt tussen licht en donker en onthoudt de keuze', async () => {
    mockFetch(gezond);
    document.documentElement.dataset.theme = 'light';
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(screen.getByRole('button', { name: 'Schakel naar donker thema' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('finos-thema')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Schakel naar licht thema' })).toBeInTheDocument();
  });

  it('verbergt bedragen en zegt dat de knop is ingedrukt', async () => {
    mockFetch(gezond);
    const gebruiker = userEvent.setup();
    await renderApp('/');
    const knop = screen.getByRole('button', { name: 'Bedragen verbergen' });
    expect(knop).toHaveAttribute('aria-pressed', 'false');
    await gebruiker.click(knop);
    expect(knop).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.privacy).toBe('aan');
  });
});

describe('stand van de gegevens', () => {
  it('meldt "Alles bijgewerkt" als er niets aandacht vraagt', async () => {
    mockFetch({
      '/api/dashboard': {
        json: maakDashboard((d) => {
          d.aandacht = [
            { sleutel: 'controle', niveau: 'goed', titel: 'Cijfers gecontroleerd', tekst: 'ok', actie: null },
          ];
        }),
      },
    });
    await renderApp('/');
    expect(await screen.findByRole('button', { name: /Alles bijgewerkt/ })).toBeInTheDocument();
  });

  it('meldt "Aandacht nodig" met het laatste synchronisatiemoment, dag erbij', async () => {
    mockFetch(gezond);
    await renderApp('/');
    const pil = await screen.findByRole('button', { name: /Aandacht nodig/ });
    expect(pil).toHaveTextContent('Sync gisteren 16:53');
  });

  it('meldt "Geen verbinding" als de server niet antwoordt, in plaats van een leeg scherm', async () => {
    mockFetch({ '/api/dashboard': 'netwerkfout' });
    await renderApp('/');
    expect(await screen.findByRole('button', { name: /Geen verbinding/ })).toBeInTheDocument();
  });

  it('opent de meldingen en ververst op verzoek', async () => {
    const { aanroepen } = mockFetch({
      ...gezond,
      '/api/vernieuw': { json: { ok: true, fout: null, geladen: '2026-09-30T07:00:00.000Z' } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/');
    await gebruiker.click(await screen.findByRole('button', { name: /Aandacht nodig/ }));
    const paneel = await screen.findByRole('dialog', { name: 'Gegevens en meldingen' });
    expect(within(paneel).getByText('3 transacties zonder categorie')).toBeInTheDocument();
    await gebruiker.click(within(paneel).getByRole('button', { name: 'Nu verversen' }));
    expect(await screen.findByText('Gegevens ververst.')).toBeInTheDocument();
    const post = aanroepen.find((a) => a.pad === '/api/vernieuw');
    expect(post?.init?.method).toBe('POST');
  });
});
