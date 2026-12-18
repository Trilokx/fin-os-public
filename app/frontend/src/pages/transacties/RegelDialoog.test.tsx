import type { RegelVoorbeeld } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { maakDashboard, maakLijst, maakOpties, maakTransactie, mockFetch, renderApp } from '../../test/hulp';

const basis = {
  '/api/dashboard': { json: maakDashboard() },
  '/api/opties': { json: maakOpties() },
  '/api/transacties': { json: maakLijst() },
};
const voorbeeld = (extra: Partial<RegelVoorbeeld> = {}): RegelVoorbeeld => ({
  tekst: 'ALBERT HEIJN',
  categorieId: 'c-eten',
  categorie: 'Boodschappen',
  totaal: 6,
  zonderCategorie: 2,
  anders: 3,
  gelijk: 1,
  overgeslagen: 1,
  voorbeelden: [maakTransactie({ id: 'voorbeeld', naam: 'Voorbeeldwinkel' })],
  bestaandeRegel: null,
  overlap: [],
  ...extra,
});

async function openRegel() {
  const gebruiker = userEvent.setup();
  await renderApp('/transacties?open=tx-1');
  await gebruiker.click(await screen.findByRole('button', { name: /Ook voor toekomstige betalingen/ }));
  const dialoog = await screen.findByRole('dialog', { name: 'Regel maken' });
  return { gebruiker, dialoog, submit: () => within(dialoog).getByRole('button', { name: /^Maak regel/ }) };
}

describe('regel maken', () => {
  it.each([
    ['zonder-categorie', /Alleen die nog geen categorie hebben/, 2],
    ['alles', /Ook die al een andere categorie hebben/, 5],
    ['geen', /Geen: de regel geldt alleen/, 0],
  ] as const)(
    'toont het voorbeeld, maakt de gekozen regel (%s), sluit en kan terugdraaien',
    async (toepassen, label, aantal) => {
      const { aanroepen } = mockFetch({
        ...basis,
        '/api/regels/voorbeeld': { json: voorbeeld() },
        '/api/regels': { json: { regelId: 'regel-1', groep: 'w-regel', ingedeeld: aantal } },
        '/api/wijzigingen/w-regel/terugdraaien': {
          json: { teruggedraaid: aantal, overgeslagen: 0, regelVerwijderd: true },
        },
      });
      const { gebruiker, dialoog, submit } = await openRegel();
      expect(within(dialoog).getByLabelText('Als de omschrijving van de bank dit bevat')).toHaveValue('ALBERT HEIJN');
      expect(await within(dialoog).findByText('Raakt 6 bestaande transacties')).toBeInTheDocument();
      expect(
        within(dialoog).getByText('2 zonder categorie · 3 met een andere categorie · 1 al goed'),
      ).toBeInTheDocument();
      expect(within(dialoog).getByRole('list', { name: 'Voorbeelden' })).toHaveTextContent('Voorbeeldwinkel');
      expect(within(dialoog).getByRole('radio', { name: /Alleen die nog geen categorie hebben/ })).toBeChecked();
      await gebruiker.click(within(dialoog).getByRole('radio', { name: label }));
      expect(submit()).toHaveTextContent(aantal ? `Maak regel en deel ${aantal} in` : 'Maak regel');
      await gebruiker.click(submit());
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Regel maken' })).not.toBeInTheDocument());
      const post = aanroepen.find((a) => a.pad === '/api/regels' && a.init?.method === 'POST');
      expect(JSON.parse(String(post?.init?.body))).toEqual({ tekst: 'ALBERT HEIJN', categorie: 'c-eten', toepassen });
      expect(
        await screen.findByText(
          aantal ? `Regel gemaakt; ${aantal} bestaande transacties ingedeeld` : 'Regel gemaakt voor nieuwe transacties',
        ),
      ).toBeInTheDocument();
      await gebruiker.click(screen.getByRole('button', { name: 'Sluiten' }));
      await gebruiker.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
      await waitFor(() =>
        expect(
          aanroepen.some((a) => a.pad === '/api/wijzigingen/w-regel/terugdraaien' && a.init?.method === 'POST'),
        ).toBe(true),
      );
      expect((await screen.findAllByText('Teruggedraaid, inclusief de regel.')).length).toBeGreaterThan(0);
    },
  );

  it('waarschuwt als een bestaande regel deze transacties al raakt', async () => {
    mockFetch({
      ...basis,
      '/api/regels/voorbeeld': {
        json: voorbeeld({
          overlap: [
            { id: 'r-ah', beschrijving: 'Omschrijving past bij "albert heijn|ah to go"', categorie: 'Boodschappen' },
          ],
        }),
      },
    });
    const { dialoog } = await openRegel();
    expect(
      await within(dialoog).findByText(/Er is al een regel die deze transacties raakt: Omschrijving past bij/),
    ).toBeInTheDocument();
  });

  it('blokkeert een botsende regel en een te korte tekst zonder schrijfaanroep', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/regels/voorbeeld': { json: voorbeeld({ bestaandeRegel: { id: 'regel-oud', categorie: 'c-huur' } }) },
    });
    const { gebruiker, dialoog, submit } = await openRegel();
    expect(
      await within(dialoog).findByText(/Er is al een regel voor deze tekst, met een andere categorie/),
    ).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    await gebruiker.click(submit());
    const tekst = within(dialoog).getByLabelText('Als de omschrijving van de bank dit bevat');
    await gebruiker.clear(tekst);
    await gebruiker.type(tekst, 'a');
    expect(submit()).toBeDisabled();
    expect(aanroepen.some((a) => a.pad === '/api/regels')).toBe(false);
  });

  it('toont een schrijfweigering en houdt het formulier open', async () => {
    mockFetch({
      ...basis,
      '/api/regels/voorbeeld': { json: voorbeeld() },
      '/api/regels': { status: 409, json: { fout: 'Regel is intussen gewijzigd.' } },
    });
    const { gebruiker, dialoog, submit } = await openRegel();
    await within(dialoog).findByText('Raakt 6 bestaande transacties');
    await gebruiker.click(submit());
    expect(await within(dialoog).findByRole('alert')).toHaveTextContent('Regel is intussen gewijzigd.');
    expect(screen.getByRole('dialog', { name: 'Regel maken' })).toBeInTheDocument();
  });

  it('wacht op het eerste succesvolle voorbeeld voordat schrijven mogelijk is', async () => {
    let antwoord = () => {};
    const wacht = new Promise<void>((resolve) => {
      antwoord = resolve;
    });
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/regels/voorbeeld': async () => {
        await wacht;
        return { json: voorbeeld() };
      },
    });
    const { gebruiker, dialoog, submit } = await openRegel();
    try {
      expect(submit()).toBeDisabled();
      await gebruiker.click(submit());
      expect(aanroepen.some((a) => a.pad === '/api/regels')).toBe(false);
    } finally {
      antwoord();
    }
    await within(dialoog).findByText('Raakt 6 bestaande transacties');
    expect(submit()).toBeEnabled();
  });

  it('blokkeert schrijven bij een mislukt voorbeeld', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/regels/voorbeeld': { status: 503, json: { fout: 'Voorbeeld tijdelijk niet beschikbaar.' } },
    });
    const { gebruiker, dialoog, submit } = await openRegel();
    expect(await within(dialoog).findByRole('alert')).toHaveTextContent('Voorbeeld tijdelijk niet beschikbaar.');
    expect(submit()).toBeDisabled();
    await gebruiker.click(submit());
    expect(aanroepen.some((a) => a.pad === '/api/regels')).toBe(false);
  });

  it.each(['tekst', 'categorie'])('blokkeert een oud voorbeeld onmiddellijk na wijziging van %s', async (veld) => {
    let antwoord = () => {};
    const wacht = new Promise<void>((resolve) => {
      antwoord = resolve;
    });
    let aanvragen = 0;
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/regels/voorbeeld': async () => {
        aanvragen += 1;
        if (aanvragen > 1) await wacht;
        return { json: voorbeeld() };
      },
    });
    const { gebruiker, dialoog, submit } = await openRegel();
    await within(dialoog).findByText('Raakt 6 bestaande transacties');
    expect(submit()).toBeEnabled();
    try {
      if (veld === 'tekst') {
        await gebruiker.type(within(dialoog).getByLabelText('Als de omschrijving van de bank dit bevat'), ' nieuw');
      } else {
        await gebruiker.click(within(dialoog).getByRole('button', { name: 'Boodschappen' }));
        await gebruiker.click(await screen.findByRole('option', { name: 'Huur' }));
      }
      expect(submit()).toBeDisabled();
      await gebruiker.click(submit());
      expect(aanroepen.some((a) => a.pad === '/api/regels')).toBe(false);
    } finally {
      antwoord();
    }
  });
});
