import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { plusDagen } from '../src/domein/datum';
import { bouwKasstroom, periodeSleutel, periodeStart, spaarquote } from '../src/domein/kasstroom';
import { analyseer, kasstroom as dashboardKasstroom } from '../src/domein/maanden';
import { TransactieIndex } from '../src/domein/transacties';
import { HttpFout } from '../src/fout';
import { boeking, categorie, groep, overboeking, VANDAAG, wereld } from './hulp';

const eten = (datum: string, bedrag: number, extra = {}) =>
  boeking('hoofd', datum, -bedrag, { category: 'c-eten', payee: 'p-ah', ...extra });
const huur = (datum: string, bedrag: number) =>
  boeking('hoofd', datum, -bedrag, { category: 'c-huur', imported_payee: 'Woonstichting' });
const salaris = (datum: string, bedrag: number) => boeking('hoofd', datum, bedrag, { category: 'c-salaris' });

/** Gegevens vanaf half mei 2026; vandaag is 30 september. */
const tx = [
  eten('2026-05-15', 1_000),
  salaris('2026-06-24', 280_000),
  huur('2026-06-01', 90_000),
  eten('2026-06-10', 2_000),
  eten('2026-06-20', 1_000),
  salaris('2026-07-24', 280_000),
  huur('2026-07-01', 90_000),
  eten('2026-07-05', 3_000),
  // Een teruggave in een uitgavencategorie verlaagt de uitgaven.
  eten('2026-07-06', -500),
  salaris('2026-08-24', 280_000),
  huur('2026-08-01', 90_000),
  salaris('2026-09-24', 280_000),
  huur('2026-09-01', 95_000),
  eten('2026-09-02', 1_500),
  // Telt nergens mee: zonder categorie, overboeking, vermogensopbouw, toekomst.
  boeking('hoofd', '2026-09-10', -700),
  ...overboeking('hoofd', 'buffer', '2026-09-25', 30_000),
  boeking('hoofd', '2026-09-26', -25_000, { category: 'c-sparen' }),
  eten('2026-10-02', 9_999),
];
const boek = new Boek(wereld(tx), VANDAAG);

describe('perioden', () => {
  it('rekent maanden om naar het begin van kwartaal en jaar', () => {
    expect(periodeStart('2026-08', 'kwartaal')).toBe('2026-07');
    expect(periodeStart('2026-12', 'kwartaal')).toBe('2026-10');
    expect(periodeStart('2026-08', 'jaar')).toBe('2026-01');
    expect(periodeSleutel('2026-07', 'kwartaal')).toBe('2026-K3');
    expect(periodeSleutel('2026-01', 'jaar')).toBe('2026');
  });

  it('geeft de spaarquote met één decimaal, en null zonder inkomen', () => {
    expect(spaarquote(280_000, 186_000)).toBe(66.4);
    expect(spaarquote(0, -5_000)).toBeNull();
    expect(spaarquote(100_000, -50_000)).toBe(-50);
  });
});

describe('kasstroom per maand', () => {
  const k = bouwKasstroom(boek, { per: 'maand' });

  it('begint bij de eerste maand met gegevens en eindigt bij deze maand', () => {
    expect(k.van).toBe('2026-05');
    expect(k.tot).toBe('2026-09');
    expect(k.perioden.map((p) => p.sleutel)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09']);
    expect(k.perioden[0]).toMatchObject({ van: '2026-05-01', tot: '2026-05-31', volledig: false, lopend: false });
    expect(k.perioden.at(-1)).toMatchObject({ van: '2026-09-01', tot: '2026-09-30', volledig: false, lopend: true });
  });

  it('telt binnen, uit en over zoals het Dashboard, met teruggaven verrekend', () => {
    expect(k.perioden.find((p) => p.sleutel === '2026-07')).toMatchObject({ in: 280_000, uit: 92_500, over: 187_500 });
    expect(k.perioden.find((p) => p.sleutel === '2026-09')).toMatchObject({ in: 280_000, uit: 96_500 });
    const dashboard = dashboardKasstroom(boek, analyseer(boek));
    for (const m of dashboard.maanden) {
      expect(k.perioden.find((p) => p.sleutel === m.m)).toMatchObject({ in: m.in, uit: m.uit, over: m.over });
    }
  });

  it('middelt alleen over volledige maanden, zoals het Dashboard', () => {
    expect(k.gemiddeld).toEqual({ perioden: 3, in: 280_000, uit: 91_833, over: 188_167, eenmalig: 0 });
    const dashboard = dashboardKasstroom(boek, analyseer(boek));
    expect(k.gemiddeld?.over).toBe(dashboard.samenvatting.gemiddeldOver);
  });

  it('verdeelt per groep en categorie, groot naar klein', () => {
    expect(k.uitgaven).toEqual([
      {
        groep: 'Vast',
        bedrag: 365_000 + 8_000,
        categorieen: [
          { id: 'c-huur', naam: 'Huur', bedrag: 365_000 },
          { id: 'c-eten', naam: 'Boodschappen', bedrag: 8_000 },
        ],
      },
    ]);
    expect(k.inkomsten).toEqual([
      { groep: 'Inkomen', bedrag: 1_120_000, categorieen: [{ id: 'c-salaris', naam: 'Salaris', bedrag: 1_120_000 }] },
    ]);
  });

  it('noemt wat nog een categorie nodig heeft apart, zonder het mee te tellen', () => {
    expect(k.zonderCategorie).toEqual({ aantal: 1, bedrag: -700 });
  });

  it('noemt de grootste bestemmingen op schone naam', () => {
    expect(k.winkels[0]).toEqual({ naam: 'Woonstichting', bedrag: 365_000, aantal: 4 });
    expect(k.winkels.find((w) => w.naam === 'Albert Heijn')).toEqual({
      naam: 'Albert Heijn',
      bedrag: 8_000,
      aantal: 6,
    });
  });

  it('maakt een sluitende sankey van inkomen naar bestemming en wat er over is', () => {
    const erin = k.sankey.stromen.filter((s) => s.naar === 'totaal').reduce((s, x) => s + x.bedrag, 0);
    const eruit = k.sankey.stromen.filter((s) => s.van === 'totaal').reduce((s, x) => s + x.bedrag, 0);
    expect(erin).toBe(eruit);
    expect(k.sankey.stromen).toContainEqual({ van: 'totaal', naar: 'over', bedrag: k.totaal.over });
  });

  it('telt het totaal over het bereik en de spaarquote', () => {
    expect(k.totaal).toEqual({ in: 1_120_000, uit: 373_000, over: 747_000, spaarquote: 66.7 });
  });
});

describe('bereik', () => {
  it('telt per kwartaal en per jaar hetzelfde totaal', () => {
    const maand = bouwKasstroom(boek, { per: 'maand' });
    const kwartaal = bouwKasstroom(boek, { per: 'kwartaal' });
    const jaar = bouwKasstroom(boek, { per: 'jaar' });
    expect(kwartaal.perioden.map((p) => p.sleutel)).toEqual(['2026-K2', '2026-K3']);
    expect(kwartaal.perioden[1]).toMatchObject({ lopend: true, volledig: false, van: '2026-07-01', tot: '2026-09-30' });
    expect(jaar.perioden.map((p) => p.sleutel)).toEqual(['2026']);
    expect(kwartaal.totaal).toEqual(maand.totaal);
    expect(jaar.totaal).toEqual(maand.totaal);
  });

  it('volgt een gekozen bereik, ook in het verleden', () => {
    const k = bouwKasstroom(boek, { per: 'maand', van: '2026-06', tot: '2026-07' });
    expect(k.perioden.map((p) => p.sleutel)).toEqual(['2026-06', '2026-07']);
    expect(k.totaal.uit).toBe(93_000 + 92_500);
    expect(k.perioden.every((p) => p.volledig)).toBe(true);
  });

  it('is leeg voor een bereik vóór de eerste gegevens, en zonder gegevens', () => {
    expect(bouwKasstroom(boek, { van: '2025-01', tot: '2025-03' }).perioden).toEqual([]);
    const leeg = bouwKasstroom(new Boek(wereld([]), VANDAAG), {});
    expect(leeg).toMatchObject({ eersteMaand: null, van: null, perioden: [], gemiddeld: null });
  });

  it('weigert een omgekeerd of te lang bereik en een begin in de toekomst', () => {
    expect(() => bouwKasstroom(boek, { van: '2026-08', tot: '2026-06' })).toThrow(HttpFout);
    expect(() => bouwKasstroom(boek, { van: '2026-11' })).toThrow(HttpFout);
    const oud = new Boek(wereld([eten('2015-01-10', 100)]), VANDAAG);
    expect(() => bouwKasstroom(oud, { per: 'maand', van: '2015-01' })).toThrow(/hooguit 60/);
    expect(bouwKasstroom(oud, { per: 'jaar' }).perioden).toHaveLength(5);
  });

  it('zet teruggaven die groter zijn dan de uitgaven aan de inkomstenkant van de sankey', () => {
    const b = new Boek(
      wereld([salaris('2026-09-24', 1_000), eten('2026-09-02', 500), eten('2026-09-03', -2_000)], {
        groups: [groep('g-inkomen', 'Inkomen'), groep('g-vast', 'Vast')],
        categories: [
          categorie('c-salaris', 'Salaris', 'g-inkomen', { is_income: true }),
          categorie('c-eten', 'Boodschappen', 'g-vast'),
        ],
      }),
      VANDAAG,
    );
    const k = bouwKasstroom(b, {});
    expect(k.totaal).toMatchObject({ in: 1_000, uit: -1_500, over: 2_500 });
    expect(k.sankey.stromen).toEqual([
      { van: 'in:c-salaris', naar: 'totaal', bedrag: 1_000 },
      { van: 'uit:Vast', naar: 'totaal', bedrag: 1_500 },
      { van: 'totaal', naar: 'over', bedrag: 2_500 },
    ]);
  });
});

describe('sankey met veel groepen', () => {
  it('houdt de zes grootste bestemmingen apart en voegt de rest samen, zonder dat er iets zoekraakt', () => {
    const groepen = Array.from({ length: 9 }, (_, i) => groep(`g-${i}`, `Groep ${i}`));
    const categorieen = groepen.map((g, i) => categorie(`c-${i}`, `Categorie ${i}`, g.id));
    const b = new Boek(
      wereld(
        [
          salaris('2026-09-24', 100_000),
          ...categorieen.map((c, i) => boeking('hoofd', '2026-09-10', -(1_000 * (i + 1)), { category: c.id })),
        ],
        {
          groups: [groep('g-inkomen', 'Inkomen'), ...groepen],
          categories: [categorie('c-salaris', 'Salaris', 'g-inkomen', { is_income: true }), ...categorieen],
        },
      ),
      VANDAAG,
    );
    const k = bouwKasstroom(b, {});
    const doelen = k.sankey.stromen.filter((s) => s.van === 'totaal' && s.naar !== 'over');
    expect(doelen.map((s) => s.naar)).toEqual([
      'uit:Groep 8',
      'uit:Groep 7',
      'uit:Groep 6',
      'uit:Groep 5',
      'uit:Groep 4',
      'uit:Groep 3',
      'uit:overig',
    ]);
    expect(doelen.at(-1)?.bedrag).toBe(1_000 + 2_000 + 3_000);
    expect(k.sankey.knopen.find((n) => n.id === 'uit:overig')?.naam).toBe('Overige uitgaven');
    expect(k.uitgaven).toHaveLength(9);
  });
});

describe('kasstroom bij willekeurige boekingen', () => {
  const rekeningen = ['hoofd', 'betaal', 'kaart', 'buffer', 'pensioen', 'duo'] as const;
  const categorieen = [null, 'c-salaris', 'c-huur', 'c-eten', 'c-sparen'] as const;
  const boekingArb = fc.record({
    account: fc.constantFrom(...rekeningen),
    dagen: fc.integer({ min: -700, max: 15 }),
    bedrag: fc.integer({ min: -400_000, max: 400_000 }),
    categorie: fc.constantFrom(...categorieen),
  });

  it('sluit altijd: perioden, verdeling, sankey en de transactielijst tellen hetzelfde', () => {
    fc.assert(
      fc.property(
        fc.array(boekingArb, { maxLength: 60 }),
        fc.constantFrom('maand', 'kwartaal', 'jaar'),
        (lijst, per) => {
          const b = new Boek(
            wereld([
              boeking('hoofd', '2024-11-01', -100, { category: 'c-eten' }),
              ...lijst.map((x) => boeking(x.account, plusDagen(VANDAAG, x.dagen), x.bedrag, { category: x.categorie })),
            ]),
            VANDAAG,
          );
          const k = bouwKasstroom(b, { per: per as 'maand' });
          const somPerioden = k.perioden.reduce((s, p) => ({ in: s.in + p.in, uit: s.uit + p.uit }), { in: 0, uit: 0 });
          expect(somPerioden).toEqual({ in: k.totaal.in, uit: k.totaal.uit });
          expect(k.uitgaven.reduce((s, g) => s + g.bedrag, 0)).toBe(k.totaal.uit);
          expect(k.inkomsten.reduce((s, g) => s + g.bedrag, 0)).toBe(k.totaal.in);
          for (const g of k.uitgaven) expect(g.categorieen.reduce((s, c) => s + c.bedrag, 0)).toBe(g.bedrag);
          const erin = k.sankey.stromen.filter((s) => s.naar === 'totaal').reduce((s, x) => s + x.bedrag, 0);
          const eruit = k.sankey.stromen.filter((s) => s.van === 'totaal').reduce((s, x) => s + x.bedrag, 0);
          expect(erin).toBe(eruit);
          // Wat de lijst van transacties voor hetzelfde bereik optelt, is precies dit.
          if (k.van && k.tot) {
            const l = new TransactieIndex(b).zoek({ van: `${k.van}-01`, tot: VANDAAG, limit: 1 });
            expect({ in: l.in, uit: l.uit, geen: l.geen }).toEqual({
              in: k.totaal.in,
              uit: k.totaal.uit,
              geen: k.zonderCategorie.bedrag,
            });
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
