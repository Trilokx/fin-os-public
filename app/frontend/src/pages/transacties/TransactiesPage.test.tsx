import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { maakDashboard, maakLijst, maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

const dashboard = { '/api/dashboard': { json: maakDashboard() } };
const opties = { '/api/opties': { json: maakOpties() } };
const basis = { ...dashboard, ...opties, '/api/transacties': { json: maakLijst() } };

describe('Transacties', () => {
  it('toont de transacties per dag, met de naam, de categorie en het bedrag', async () => {
    mockFetch(basis);
    await renderApp('/transacties');
    const lijst = await screen.findByRole('list', { name: 'Transacties' });
    expect(within(lijst).getByText('Albert Heijn')).toBeInTheDocument();
    expect(within(lijst).getByText('Boodschappen')).toBeInTheDocument();
    expect(within(lijst).getByText('−€ 42,99')).toBeInTheDocument();
    expect(within(lijst).getByText('+€ 2.800,00')).toBeInTheDocument();
    // De dag van "vandaag" komt van de server, niet van de klok van de browser.
    expect(within(lijst).getByText('Vandaag')).toBeInTheDocument();
    expect(within(lijst).getByText('Gisteren')).toBeInTheDocument();
    expect(document.title).toBe('Transacties · Fin OS');
  });

  it('zegt hoeveel transacties er zijn en wat er binnenkomt en uitgaat', async () => {
    mockFetch(basis);
    await renderApp('/transacties');
    await screen.findByRole('list', { name: 'Transacties' });
    expect(screen.getByText('3 transacties')).toBeInTheDocument();
    const samenvatting = screen.getByText(/Binnen/).closest('div') as HTMLElement;
    expect(within(samenvatting).getByText('€ 2.800')).toBeInTheDocument();
    expect(within(samenvatting).getByText('€ 43')).toBeInTheDocument();
  });

  it('noemt transacties zonder categorie apart, en toont een uitnodiging om ze in te delen', async () => {
    const zonder = maakTransactie({
      id: 'tx-9',
      naam: 'Bakkerij De Graaf',
      bedrag: -1_875,
      categorieId: null,
      categorie: null,
      groep: null,
      soort: 'geen',
    });
    mockFetch({ ...basis, '/api/transacties': { json: maakLijst([zonder]) } });
    await renderApp('/transacties');
    expect(await screen.findByText('Indelen')).toBeInTheDocument();
    expect(screen.getByText(/Nog niet ingedeeld/)).toHaveTextContent(/€ 19/);
  });

  it('toont in de lijst een korte omschrijving en in het paneel alle gegevens van de bank op verzoek', async () => {
    const pin = maakTransactie({
      id: 'tx-pin',
      naam: 'Albert Heijn',
      bank: 'Albert Heijn 1079',
      omschrijving: 'Pinbetaling (Apple Pay)',
      banktekst: 'Albert Heijn 1079 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: 29-09-2026 Tijd: 09:58 Apple Pay',
    });
    mockFetch({ ...basis, '/api/transacties': { json: maakLijst([pin]) } });
    const gebruiker = userEvent.setup();
    await renderApp('/transacties');
    const lijst = await screen.findByRole('list', { name: 'Transacties' });
    // De lijst blijft leesbaar: geen kaartnummers en tijden in de regel.
    expect(within(lijst).getByText(/Hoofdrekening · Pinbetaling \(Apple Pay\)/)).toBeInTheDocument();
    expect(within(lijst).queryByText(/Kaartnr/)).not.toBeInTheDocument();
    await gebruiker.click(within(lijst).getByRole('button', { name: /^Albert Heijn, .*Toon details/ }));
    const paneel = await screen.findByRole('dialog');
    expect(within(paneel).getByText('Pinbetaling (Apple Pay)')).toBeInTheDocument();
    expect(within(paneel).getByText('Alle gegevens van de bank')).toBeInTheDocument();
    await gebruiker.click(within(paneel).getByText('Alle gegevens van de bank'));
    expect(within(paneel).getByText(/Kaartnr: 4556 18\*\* \*\*\*\* 2703/)).toBeVisible();
  });

  it('noemt een overboeking waarvan de andere helft ontbreekt', async () => {
    const halve = maakTransactie({
      id: 'tx-h',
      naam: 'Overboeking naar Buffer',
      bedrag: -30_000,
      soort: 'intern',
      categorieId: null,
      categorie: null,
      groep: null,
      bank: null,
      overboeking: { rekening: 'Buffer', gekoppeld: false },
    });
    mockFetch({ ...basis, '/api/transacties': { json: maakLijst([halve]) } });
    await renderApp('/transacties');
    expect(await screen.findByText('De andere helft ontbreekt')).toBeInTheDocument();
  });

  it('meldt transacties die voor later gepland staan en nog niet meetellen', async () => {
    mockFetch({ ...basis, '/api/transacties': { json: maakLijst(undefined, { toekomstig: 2 }) } });
    await renderApp('/transacties');
    expect(await screen.findByText(/2 transacties staan gepland voor later/)).toBeInTheDocument();
  });

  describe('detailpaneel', () => {
    it('opent met een klik, zet dat in het adres, en sluit met Escape', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Albert Heijn, −€ 42,99/ }));
      const paneel = await screen.findByRole('dialog', { name: 'Transactie van € 42,99' });
      expect(within(paneel).getByRole('heading', { name: 'Albert Heijn' })).toBeInTheDocument();
      expect(within(paneel).getByText('ALBERT HEIJN 1234 AMSTERDAM NLD')).toBeInTheDocument();
      expect(within(paneel).getByText('Telt mee als uitgave')).toBeInTheDocument();
      expect(within(paneel).getByRole('link', { name: 'Hoofdrekening' })).toHaveAttribute(
        'href',
        '/rekeningen/rek-hoofd',
      );
      expect(router.state.location.search).toMatchObject({ open: 'tx-1' });
      await gebruiker.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(router.state.location.search).not.toHaveProperty('open');
    });

    it('opent direct vanuit een adres, ook als de transactie niet in de lijst staat', async () => {
      const ver = maakTransactie({ id: 'tx-oud', naam: 'Oude betaling', datum: '2020-01-05', bedrag: -500 });
      mockFetch({ ...basis, '/api/transacties/tx-oud': { json: ver } });
      await renderApp('/transacties?open=tx-oud');
      const paneel = await screen.findByRole('dialog', { name: 'Transactie van € 5,00' });
      expect(within(paneel).getByRole('heading', { name: 'Oude betaling' })).toBeInTheDocument();
    });

    it('zegt eerlijk dat een transactie niet meer bestaat', async () => {
      mockFetch({ ...basis, '/api/transacties/weg': { status: 404, json: { fout: 'Transactie niet gevonden' } } });
      await renderApp('/transacties?open=weg');
      expect(await screen.findByText('Deze transactie bestaat niet meer')).toBeInTheDocument();
    });

    it('legt een overboeking zonder andere helft uit, en toont de splitsing', async () => {
      const t = maakTransactie({
        id: 'tx-s',
        naam: 'Overboeking naar Buffer',
        bedrag: -30_000,
        soort: 'intern',
        categorieId: null,
        categorie: null,
        groep: null,
        bank: null,
        overboeking: { rekening: 'Buffer', gekoppeld: false },
        splitsing: { totaal: -6_000, delen: 2 },
      });
      mockFetch({ ...basis, '/api/transacties': { json: maakLijst([t]) } });
      await renderApp('/transacties?open=tx-s');
      const paneel = await screen.findByRole('dialog');
      expect(await within(paneel).findByText('Naar Buffer')).toBeInTheDocument();
      expect(within(paneel).getByText(/De andere helft van deze overboeking ontbreekt/)).toBeInTheDocument();
      expect(within(paneel).getByText(/Onderdeel van € 60,00 verdeeld over 2 categorieën/)).toBeInTheDocument();
    });
  });

  describe('zoeken en filteren', () => {
    it('vraagt de server met de filters uit het adres', async () => {
      const { aanroepen } = mockFetch(basis);
      await renderApp('/transacties?soort=%5B%22geen%22%5D&rekening=%5B%22rek-hoofd%22%5D&van=2026-09-01');
      await screen.findByRole('list', { name: 'Transacties' });
      expect(aanroepen.map((a) => a.pad)).toContain(
        '/api/transacties?rekening=rek-hoofd&soort=geen&van=2026-09-01&limit=100',
      );
    });

    it('zoekt na een korte pauze en zet de zoekterm in het adres', async () => {
      const { aanroepen } = mockFetch(basis);
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties');
      await screen.findByRole('list', { name: 'Transacties' });
      await gebruiker.type(screen.getByRole('searchbox', { name: 'Zoeken in transacties' }), 'bol');
      await waitFor(() => expect(router.state.location.search).toMatchObject({ q: 'bol' }), { timeout: 2000 });
      await waitFor(() => expect(aanroepen.map((a) => a.pad)).toContain('/api/transacties?q=bol&limit=100'));
    });

    it('springt met / naar het zoekveld', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await screen.findByRole('list', { name: 'Transacties' });
      await gebruiker.keyboard('/');
      expect(screen.getByRole('searchbox', { name: 'Zoeken in transacties' })).toHaveFocus();
    });

    it('toont een gekozen filter als chip, en wist het met de chip', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties?van=2026-09-01&tot=2026-09-30');
      expect(await screen.findByRole('button', { name: 'Periode: Deze maand' })).toBeInTheDocument();
      expect(screen.getByText('3 transacties bij dit filter')).toBeInTheDocument();
      await gebruiker.click(screen.getByRole('button', { name: 'Wis filter Periode' }));
      await waitFor(() => expect(router.state.location.search).not.toHaveProperty('van'));
      expect(screen.getByRole('button', { name: 'Periode' })).toBeInTheDocument();
    });

    it('kiest een type in het paneel van de chip', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: 'Type' }));
      await gebruiker.click(await screen.findByRole('checkbox', { name: 'Zonder categorie' }));
      await waitFor(() => expect(router.state.location.search).toMatchObject({ soort: ['geen'] }));
      expect(screen.getByRole('button', { name: 'Type: Zonder categorie' })).toBeInTheDocument();
    });

    it('filtert op een bedrag en zet het in centen in het adres', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: 'Bedrag' }));
      await gebruiker.type(await screen.findByRole('textbox', { name: /Van/ }), '12,50{Enter}');
      await waitFor(() => expect(router.state.location.search).toMatchObject({ min: 1250 }));
      expect(screen.getByRole('button', { name: /^Bedrag: vanaf €\s12,50$/ })).toBeInTheDocument();
    });

    it('zoekt een categorie in de lijst met accenten en hoofdletters buiten beschouwing', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: 'Categorie' }));
      await gebruiker.type(await screen.findByRole('searchbox', { name: 'Zoek categorieën' }), 'BOODSCHAP');
      expect(screen.getByRole('checkbox', { name: 'Boodschappen' })).toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Huur' })).not.toBeInTheDocument();
      // Een verborgen categorie is niet te kiezen.
      expect(screen.queryByRole('checkbox', { name: 'Oude categorie' })).not.toBeInTheDocument();
    });
  });

  describe('toestanden', () => {
    it('toont eerst grijze regels en daarna de lijst', async () => {
      mockFetch(basis);
      await renderApp('/transacties');
      expect(screen.getByText('Transacties laden…')).toBeInTheDocument();
      await screen.findByRole('list', { name: 'Transacties' });
      expect(screen.queryByText('Transacties laden…')).not.toBeInTheDocument();
    });

    it('legt uit dat er niets gevonden is en biedt aan de filters te wissen', async () => {
      mockFetch({ ...basis, '/api/transacties': { json: maakLijst([]) } });
      const gebruiker = userEvent.setup();
      const { router } = await renderApp('/transacties?q=xyz');
      expect(await screen.findByText('Geen transacties bij dit filter')).toBeInTheDocument();
      await gebruiker.click(screen.getByRole('button', { name: 'Toon alle transacties' }));
      await waitFor(() => expect(router.state.location.search).toEqual({}));
    });

    it('zegt bij een lege administratie dat er nog niets is', async () => {
      mockFetch({ ...basis, '/api/transacties': { json: maakLijst([]) } });
      await renderApp('/transacties');
      expect(await screen.findByText('Nog geen transacties')).toBeInTheDocument();
    });

    it('toont een foutmelding met opnieuw proberen als de server niet antwoordt', async () => {
      let stuk = true;
      mockFetch({
        ...basis,
        '/api/transacties': () => (stuk ? { status: 503, json: { fout: 'Nog aan het laden' } } : { json: maakLijst() }),
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      expect(await screen.findByText('De transacties konden niet worden geladen')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('Nog aan het laden');
      stuk = false;
      await gebruiker.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
      expect(await screen.findByRole('list', { name: 'Transacties' })).toBeInTheDocument();
    });

    it('laadt de volgende pagina zodra het einde van de lijst in beeld komt', async () => {
      const eerste = maakLijst([maakTransactie({ id: 'a1', naam: 'Eerste winkel' })], {
        aantal: 2,
        volgende: 'cursor-2',
      });
      const tweede = maakLijst([maakTransactie({ id: 'b1', naam: 'Tweede winkel', datum: '2026-09-01' })], {
        aantal: 2,
      });
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/transacties?limit=100': { json: eerste },
        '/api/transacties?cursor=cursor-2&limit=100': { json: tweede },
      });
      await renderApp('/transacties');
      expect(await screen.findByText('Eerste winkel')).toBeInTheDocument();
      expect(await screen.findByText('Tweede winkel')).toBeInTheDocument();
      expect(aanroepen.map((a) => a.pad)).toContain('/api/transacties?cursor=cursor-2&limit=100');
    });
  });
});
