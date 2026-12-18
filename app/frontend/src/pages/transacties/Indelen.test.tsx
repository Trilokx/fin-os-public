import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { maakDashboard, maakLijst, maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

const basis = {
  '/api/dashboard': { json: maakDashboard() },
  '/api/opties': { json: maakOpties() },
  '/api/transacties': { json: maakLijst() },
};
const TERUG = { json: { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false } };

type Aanroep = { pad: string; init?: RequestInit };
const bodyVan = (a: Aanroep | undefined) => JSON.parse(String(a?.init?.body ?? 'null')) as unknown;
const postNaar = (aanroepen: Aanroep[], pad: string) =>
  aanroepen.find((a) => a.pad === pad && a.init?.method === 'POST');

/** Vier winkels achter elkaar, alle vier in te delen, voor bereiksselectie. */
const vierRijen = () =>
  maakLijst(
    ['een', 'twee', 'drie', 'vier'].map((naam, i) =>
      maakTransactie({ id: `tx-${i + 1}`, naam: `Winkel ${naam}`, bedrag: -(i + 1) * 100 }),
    ),
  );

describe('indelen', () => {
  describe('één transactie', () => {
    it('kiest een categorie in de regel, stuurt hem naar de server en meldt het met "Ongedaan maken"', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/categoriseer': { json: { groep: 'w-1', aantal: 1, ongewijzigd: 0 } },
        '/api/wijzigingen/w-1/terugdraaien': TERUG,
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));

      await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/categoriseer'))).toEqual({ ids: ['tx-1'], categorie: 'c-huur' });
      expect(await screen.findByText('1 transactie ingedeeld als Huur')).toBeInTheDocument();

      await gebruiker.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/wijzigingen/w-1/terugdraaien')).toBeDefined());
      expect(await screen.findByText('Teruggedraaid.')).toBeInTheDocument();
    });

    it('past de regel meteen aan, nog voordat de server antwoordt', async () => {
      let antwoord: () => void = () => {};
      const wacht = new Promise<void>((r) => {
        antwoord = r;
      });
      mockFetch({
        ...basis,
        // De server doet er even over: de regel moet al de nieuwe categorie tonen.
        '/api/categoriseer': async () => {
          await wacht;
          return { json: { groep: 'w-1', aantal: 1, ongewijzigd: 0 } };
        },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));
      expect(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Huur/ })).toBeInTheDocument();
      // De server heeft nog niet geantwoord, en er staat nog geen bevestiging.
      expect(screen.queryByText('1 transactie ingedeeld als Huur')).not.toBeInTheDocument();
      antwoord();
      expect(await screen.findByText('1 transactie ingedeeld als Huur')).toBeInTheDocument();
    });

    it('zet de oude stand terug en zegt wat er misging als de server het weigert', async () => {
      mockFetch({
        ...basis,
        '/api/categoriseer': {
          status: 409,
          json: { fout: 'Een overboeking tussen eigen rekeningen heeft geen categorie.' },
        },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));
      expect(
        await screen.findByText('Indelen mislukt. Een overboeking tussen eigen rekeningen heeft geen categorie.'),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }),
      ).toBeInTheDocument();
    });

    it('haalt een categorie weg', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/categoriseer': { json: { groep: 'w-2', aantal: 1, ongewijzigd: 0 } },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Categorie weghalen' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/categoriseer'))).toEqual({ ids: ['tx-1'], categorie: null });
      expect(await screen.findByText('Categorie weggehaald bij 1 transactie')).toBeInTheDocument();
    });

    it('zegt dat er niets te wijzigen viel als het al zo was', async () => {
      mockFetch({ ...basis, '/api/categoriseer': { json: { groep: null, aantal: 0, ongewijzigd: 1 } } });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Boodschappen' }));
      expect(await screen.findByText('Dit was al zo ingedeeld.')).toBeInTheDocument();
    });

    it('biedt geen kiezer bij een overboeking, want die heeft geen categorie', async () => {
      mockFetch(basis);
      await renderApp('/transacties');
      const lijst = await screen.findByRole('list', { name: 'Transacties' });
      expect(within(lijst).getByText('Geen categorie nodig')).toBeInTheDocument();
      expect(within(lijst).queryByRole('button', { name: /Categorie van Overboeking/ })).not.toBeInTheDocument();
    });

    it('zet inkomsten bovenaan in de kiezer bij geld dat binnenkomt, en verbergt verborgen categorieën', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Werkgever BV: Salaris/ }));
      const opties = await screen.findAllByRole('option');
      expect(opties.map((o) => o.textContent)).toEqual(['Categorie weghalen', 'Salaris', 'Huur', 'Boodschappen']);
    });

    it('zoekt in de kiezer op naam en op groep', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('button', { name: /Categorie van Albert Heijn: Boodschappen/ }));
      await gebruiker.type(await screen.findByRole('combobox', { name: 'Zoek een categorie' }), 'won');
      expect(screen.getByRole('option', { name: 'Huur' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'Salaris' })).not.toBeInTheDocument();
    });

    it('kiest met het toetsenbord: c opent de kiezer voor de regel waar je staat', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      const rij = await screen.findByRole('button', { name: /^Albert Heijn, .*Toon details/ });
      rij.focus();
      await gebruiker.keyboard('c');
      expect(await screen.findByRole('combobox', { name: 'Zoek een categorie' })).toBeInTheDocument();
    });
  });

  describe('meerdere tegelijk', () => {
    it('selecteert twee transacties en deelt ze in één keer in, waarna de selectie weg is', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/categoriseer': { json: { groep: 'w-3', aantal: 2, ongewijzigd: 0 } },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('checkbox', { name: /Selecteer Albert Heijn/ }));
      await gebruiker.click(screen.getByRole('checkbox', { name: /Selecteer Werkgever BV/ }));
      expect(screen.getByText('2 transacties geselecteerd')).toBeInTheDocument();

      await gebruiker.click(screen.getByRole('button', { name: 'Categorie kiezen' }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/categoriseer'))).toEqual({ ids: ['tx-1', 'tx-2'], categorie: 'c-huur' });
      expect(await screen.findByText('2 transacties ingedeeld als Huur')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText('2 transacties geselecteerd')).not.toBeInTheDocument());
    });

    it('geeft een overboeking geen selectievakje', async () => {
      mockFetch(basis);
      await renderApp('/transacties');
      await screen.findByRole('checkbox', { name: /Selecteer Albert Heijn/ });
      expect(screen.queryByRole('checkbox', { name: /Selecteer Overboeking naar Buffer/ })).not.toBeInTheDocument();
    });

    it('wist de selectie met Escape en met de knop', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('checkbox', { name: /Selecteer Albert Heijn/ }));
      expect(screen.getByText('1 transactie geselecteerd')).toBeInTheDocument();
      await gebruiker.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('1 transactie geselecteerd')).not.toBeInTheDocument());
      await gebruiker.click(screen.getByRole('checkbox', { name: /Selecteer Albert Heijn/ }));
      await gebruiker.click(screen.getByRole('button', { name: 'Wis selectie' }));
      expect(screen.queryByText('1 transactie geselecteerd')).not.toBeInTheDocument();
    });

    it('selecteert een bereik met shift', async () => {
      mockFetch({ ...basis, '/api/transacties': { json: vierRijen() } });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('checkbox', { name: /Selecteer Winkel een/ }));
      await gebruiker.keyboard('{Shift>}');
      await gebruiker.click(screen.getByRole('checkbox', { name: /Selecteer Winkel drie/ }));
      await gebruiker.keyboard('{/Shift}');
      expect(screen.getByText('3 transacties geselecteerd')).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: /Selecteer Winkel vier/ })).not.toBeChecked();
    });

    it('selecteert met x de regel waar je staat', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      const rij = await screen.findByRole('button', { name: /^Albert Heijn, .*Toon details/ });
      rij.focus();
      await gebruiker.keyboard('x');
      expect(screen.getByText('1 transactie geselecteerd')).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: /Selecteer Albert Heijn/ })).toBeChecked();
    });

    it('opent met c de kiezer voor de hele selectie', async () => {
      mockFetch(basis);
      const gebruiker = userEvent.setup();
      await renderApp('/transacties');
      await gebruiker.click(await screen.findByRole('checkbox', { name: /Selecteer Albert Heijn/ }));
      await gebruiker.click(document.body);
      await gebruiker.keyboard('c');
      expect(await screen.findByRole('combobox', { name: 'Zoek een categorie' })).toBeInTheDocument();
    });
  });

  describe('vanuit het detailpaneel', () => {
    it('kiest daar ook een categorie', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/categoriseer': { json: { groep: 'w-4', aantal: 1, ongewijzigd: 0 } },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/transacties?open=tx-1');
      const paneel = await screen.findByRole('dialog');
      await gebruiker.click(await within(paneel).findByRole('button', { name: /Categorie van Albert Heijn/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/categoriseer'))).toEqual({ ids: ['tx-1'], categorie: 'c-huur' });
    });

    it('markeert een transactie als eenmalig met een schakelaar, en maakt dat ongedaan', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/eenmalig': { json: { groep: 'w-9', aantal: 1, ongewijzigd: 0 } },
        '/api/wijzigingen/w-9/terugdraaien': TERUG,
      });
      // jsdom kent geen CSS: de melding heeft in de browser zelf `pointer-events: auto` boven het paneel.
      const gebruiker = userEvent.setup({ pointerEventsCheck: 0 });
      await renderApp('/transacties?open=tx-1');
      const paneel = await screen.findByRole('dialog');
      const schakelaar = await within(paneel).findByRole('switch', { name: 'Telt niet mee in gemiddelden' });
      expect(schakelaar).toHaveAttribute('aria-checked', 'false');
      await gebruiker.click(schakelaar);
      await waitFor(() => expect(postNaar(aanroepen, '/api/eenmalig')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/eenmalig'))).toEqual({ ids: ['tx-1'], eenmalig: true });
      expect(await screen.findByText('1 transactie telt niet mee in gemiddelden')).toBeInTheDocument();
      await gebruiker.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/wijzigingen/w-9/terugdraaien')).toBeDefined());
      // Het paneel blijft open: de melding hoort bij wat je daar deed.
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('houdt een transactie buiten inkomsten en uitgaven met een schakelaar', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/meetellen': { json: { groep: 'w-8', aantal: 1, ongewijzigd: 0 } },
      });
      const gebruiker = userEvent.setup({ pointerEventsCheck: 0 });
      await renderApp('/transacties?open=tx-1');
      const paneel = await screen.findByRole('dialog');
      const schakelaar = await within(paneel).findByRole('switch', { name: 'Telt niet mee in inkomsten en uitgaven' });
      expect(schakelaar).toHaveAttribute('aria-checked', 'false');
      await gebruiker.click(schakelaar);
      await waitFor(() => expect(postNaar(aanroepen, '/api/meetellen')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/meetellen'))).toEqual({ ids: ['tx-1'], meetellen: false });
      expect(await screen.findByText('1 transactie telt niet mee in inkomsten en uitgaven')).toBeInTheDocument();
    });

    it('toont een eenmalige transactie in de lijst met een label, ook voor schermlezers', async () => {
      mockFetch({
        ...basis,
        '/api/transacties': { json: maakLijst([maakTransactie({ id: 'tx-e', naam: 'Verhuisbus', eenmalig: true })]) },
      });
      await renderApp('/transacties');
      const rij = await screen.findByRole('button', { name: /^Verhuisbus, .*, eenmalig\. Toon details$/ });
      expect(rij).toHaveTextContent('VerhuisbusEenmalig');
    });

    it('biedt geen regel aan bij een overboeking', async () => {
      mockFetch(basis);
      await renderApp('/transacties?open=tx-3');
      const paneel = await screen.findByRole('dialog');
      await within(paneel).findByRole('heading', { name: 'Overboeking naar Buffer' });
      expect(within(paneel).queryByRole('button', { name: /toekomstige betalingen/ })).not.toBeInTheDocument();
    });
  });

  describe('op het Dashboard', () => {
    it('deelt een transactie uit "te beoordelen" meteen in, en de regel verdwijnt uit het lijstje', async () => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/categoriseer': { json: { groep: 'w-5', aantal: 1, ongewijzigd: 0 } },
      });
      const gebruiker = userEvent.setup();
      await renderApp('/');
      const kaart = await screen.findByRole('region', { name: 'Te beoordelen' });
      await gebruiker.click(await within(kaart).findByRole('button', { name: /Categorie van Bol: geen/ }));
      await gebruiker.click(await screen.findByRole('option', { name: 'Boodschappen' }));
      await waitFor(() => expect(postNaar(aanroepen, '/api/categoriseer')).toBeDefined());
      expect(bodyVan(postNaar(aanroepen, '/api/categoriseer'))).toEqual({ ids: ['t1'], categorie: 'c-eten' });
      expect(await screen.findByText('1 transactie ingedeeld als Boodschappen')).toBeInTheDocument();
    });
  });
});
