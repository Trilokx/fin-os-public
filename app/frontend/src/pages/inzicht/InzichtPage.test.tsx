import { type Inzicht, type InzichtPost, InzichtSchema } from '@finos/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderApp } from '../../test/hulp';
import { procent } from './InzichtPage';

const post = (extra: Partial<InzichtPost> & Pick<InzichtPost, 'id' | 'naam' | 'totaal'>): InzichtPost => ({
  perMaand: Math.round(extra.totaal / 12),
  aandeelUitgaven: 0,
  aandeelInkomen: null,
  vorig: 0,
  vorigPerMaand: 0,
  aantal: 1,
  signalen: [],
  ...extra,
});

function maakInzicht(wijzig: (i: Inzicht) => void = () => {}): Inzicht {
  const trading = post({
    id: 'c-prop',
    naam: 'Prop-firm kosten',
    totaal: 630_000,
    aandeelUitgaven: 0.17,
    aandeelInkomen: 0.15,
    vorigPerMaand: 4_600,
    aantal: 70,
    signalen: ['groot', 'gestegen'],
  });
  const twijfel = post({
    id: 'c-tb',
    naam: 'Te beoordelen',
    totaal: 332_100,
    aandeelUitgaven: 0.09,
    signalen: ['onbekend'],
  });
  const i: Inzicht = {
    periode: '12m',
    maanden: 12,
    van: '2025-10-01',
    tot: '2026-09-30',
    vorigVan: '2024-10-01',
    vorigTot: '2025-09-30',
    vorigVolledig: true,
    inkomen: { totaal: 4_171_200, perMaand: 347_600, vorig: 2_171_300 },
    uitgaven: { totaal: 3_806_600, perMaand: 317_200, vorig: 4_461_900 },
    over: { totaal: 364_600, perMaand: 30_400, spaarquote: 0.087 },
    aflossingen: { totaal: 665_000, perMaand: 55_400 },
    onbekend: { totaal: 645_100, perMaand: 53_800, aandeel: 0.17 },
    eenmalig: { totaal: 0, aantal: 0 },
    vorigOnbekend: { perMaand: 190_000, aandeel: 0.42 },
    balans: {
      bezit: 1_250_000,
      schuld: 2_000_000,
      netto: -750_000,
      bezitDelen: [{ sleutel: 'sparen', naam: 'Spaargeld', waarde: 1_250_000 }],
      schuldDelen: [{ sleutel: 'duo', naam: 'DUO', waarde: 2_000_000 }],
      inkomenUitBezitPerMaand: 125,
      inkomenUitWerkPerMaand: 280_700,
      vasteLastenPerMaand: 150_000,
      dekking: 0.0008,
    },
    groepen: [
      {
        ...post({
          id: 'g-trading',
          naam: 'Trading',
          totaal: 630_000,
          aandeelUitgaven: 0.17,
          signalen: ['groot', 'gestegen'],
        }),
        categorieen: [trading],
      },
      {
        ...post({ id: 'g-ov', naam: 'Overig & te beoordelen', totaal: 332_100, aandeelUitgaven: 0.09 }),
        categorieen: [twijfel],
      },
    ],
  };
  wijzig(i);
  return InzichtSchema.parse(i);
}

describe('Inzicht', () => {
  it('schrijft een aandeel als heel percentage', () => {
    expect(procent(0.173)).toBe('17%');
    expect(procent(0.001)).toBe('<1%');
    expect(procent(0)).toBe('0%');
  });

  it('toont de maandcijfers, wat opvalt en de groepen', async () => {
    mockFetch({ '/api/inzicht': { json: maakInzicht() } });
    await renderApp('/inzicht');
    const totalen = (await screen.findByRole('region', { name: 'Per maand, gemiddeld' })) as HTMLElement;
    expect(within(totalen).getByText('€ 3.476')).toBeInTheDocument();
    expect(within(totalen).getByText('9% van je inkomen')).toBeInTheDocument();
    const opvalt = screen.getByRole('region', { name: 'Wat opvalt' });
    expect(within(opvalt).getByText('Prop-firm kosten')).toBeInTheDocument();
    expect(
      within(opvalt).getByText(/17% van je uitgaven, 15% van je inkomen\. Vorig jaar € 46 p\/m/),
    ).toBeInTheDocument();
    expect(within(opvalt).getByText('Bestemming onbekend')).toBeInTheDocument();
    expect(within(opvalt).getByRole('link', { name: 'Nakijken' })).toHaveAttribute('href', '/nakijken');
    expect(within(opvalt).getByText(/vorig jaar stond 42% van de uitgaven op "Te beoordelen"/)).toBeInTheDocument();
  });

  it('zet bezit tegenover schulden en toont hoeveel je bezit van je vaste lasten betaalt', async () => {
    mockFetch({ '/api/inzicht': { json: maakInzicht() } });
    await renderApp('/inzicht');
    const balans = (await screen.findByRole('region', { name: 'Balans' })) as HTMLElement;
    expect(within(balans).getByText('DUO')).toBeInTheDocument();
    expect(within(balans).getByText('−€ 7.500')).toBeInTheDocument();
    expect(within(balans).getByText(/Je bezit betaalt <1% van je vaste lasten/)).toBeInTheDocument();
  });

  it('klapt een groep open tot categorieën, met een link naar hun transacties', async () => {
    mockFetch({ '/api/inzicht': { json: maakInzicht() } });
    const gebruiker = userEvent.setup();
    await renderApp('/inzicht');
    const tabel = await screen.findByRole('table', { name: /Uitgaven per groep/ });
    const knop = within(tabel).getByRole('button', { name: 'Trading' });
    expect(knop).toHaveAttribute('aria-expanded', 'false');
    await gebruiker.click(knop);
    expect(knop).toHaveAttribute('aria-expanded', 'true');
    const link = within(tabel).getByRole('link', { name: 'Prop-firm kosten' });
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('categorie=["c-prop"]');
  });

  it('zegt het als er nog geen uitgaven zijn', async () => {
    mockFetch({ '/api/inzicht': { json: maakInzicht((i) => (i.groepen = [])) } });
    await renderApp('/inzicht');
    expect(await screen.findByText('Nog geen uitgaven')).toBeInTheDocument();
  });

  it('vraagt een kortere periode op en zegt welke maanden het zijn', async () => {
    const { aanroepen } = mockFetch({
      '/api/inzicht?periode=12m': { json: maakInzicht() },
      '/api/inzicht?periode=3m': {
        json: maakInzicht((x) => {
          x.periode = '3m';
          x.maanden = 3;
          x.van = '2026-07-01';
        }),
      },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/inzicht');
    await screen.findByRole('region', { name: 'Per maand, gemiddeld' });
    await gebruiker.click(screen.getByRole('radio', { name: '3 maanden' }));
    expect(await screen.findByText(/1 juli 2026 tot en met/)).toBeInTheDocument();
    expect(screen.getByText(/afgelopen drie volle maanden/)).toBeInTheDocument();
    expect(aanroepen.some((x) => x.pad === '/api/inzicht?periode=3m')).toBe(true);
  });
});
