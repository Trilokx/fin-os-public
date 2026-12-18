import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BudgetLaag } from '@finos/shared';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BudgetConcept } from '../src/budgetconcept';
import { Boek } from '../src/domein/boek';
import { bouwBudget, budgetGezondheid, budgetVoorstel, laagVan, PLANSTART, rondAf } from '../src/domein/budget';
import { plusDagen } from '../src/domein/datum';
import { analyseer } from '../src/domein/maanden';
import type { BudgetRuw, Transaction } from '../src/domein/types';
import { HttpFout } from '../src/fout';
import { boeking, categorie, groep, overboeking, wereld } from './hulp';

// Na de planstart, zodat er een plan kan zijn.
const VANDAAG = '2026-11-20';

/** Een wereld met de echte namen van een paar categorieën, zodat het voorstel ze kent. */
function maakWereld(tx: Transaction[], budget?: BudgetRuw) {
  const snapshot = wereld(tx, {
    groups: [
      groep('g-in', 'Inkomsten'),
      groep('g-nood', 'Noodzakelijke uitgaven'),
      groep('g-schuld', 'Schuld'),
      groep('g-verm', 'Vermogensopbouw'),
      groep('g-eigen', 'Eigen groep'),
    ],
    categories: [
      categorie('c-salaris', 'Salaris', 'g-in', { is_income: true }),
      categorie('c-wonen', 'Wonen', 'g-nood'),
      categorie('c-aflossing', 'Aflossing', 'g-schuld'),
      categorie('c-sparen', 'Sparen', 'g-verm'),
      categorie('c-hobby', 'Hobby', 'g-eigen'),
      categorie('c-oud', 'Oud', 'g-eigen', { hidden: true }),
    ],
  });
  return budget ? { ...snapshot, budget } : snapshot;
}

const uit = (categorieId: string, datum: string, bedrag: number) =>
  boeking('hoofd', datum, -bedrag, { category: categorieId });

describe('laag van een categorie', () => {
  const boek = new Boek(maakWereld([]), VANDAAG);
  const cat = (id: string) => {
    const c = boek.categorie(id);
    if (!c) throw new Error(id);
    return c;
  };

  it('volgt het categorievoorstel als dat bij de huidige telling past', () => {
    expect(laagVan(boek, cat('c-wonen'))).toEqual({ laag: 'vast', bron: 'voorstel' });
    expect(laagVan(boek, cat('c-sparen'))).toEqual({ laag: 'sparen', bron: 'voorstel' });
    expect(laagVan(boek, cat('c-salaris'))).toEqual({ laag: 'inkomen', bron: 'voorstel' });
  });

  it('negeert een voorstel dat niet past bij hoe de categorie nu telt', () => {
    // Het voorstel noemt aflossing intern, maar nu telt ze als uitgave: dan schatten we, zodat totalen kloppen.
    expect(laagVan(boek, cat('c-aflossing'))).toEqual({ laag: 'flexibel', bron: 'geschat' });
  });

  it('schat een onbekende categorie, en laat een eigen keuze voorgaan', () => {
    expect(laagVan(boek, cat('c-hobby'))).toEqual({ laag: 'flexibel', bron: 'geschat' });
    const eigen = new Map<string, BudgetLaag>([
      ['c-hobby', 'niet-maandelijks'],
      ['c-wonen', 'sparen'],
    ]);
    expect(laagVan(boek, cat('c-hobby'), eigen)).toEqual({ laag: 'niet-maandelijks', bron: 'eigen' });
    // Een eigen keuze die niet past (een uitgave als sparen) telt niet.
    expect(laagVan(boek, cat('c-wonen'), eigen)).toEqual({ laag: 'vast', bron: 'voorstel' });
  });

  it('schat een onbekende categorie die in hooguit vier van de twaalf maanden geld kost als niet-maandelijks', () => {
    const maanden = (n: number) => Array.from({ length: n }, (_, i) => uit('c-hobby', `2026-0${i + 1}-15`, 1_000));
    const met = (n: number) => {
      const b = new Boek(maakWereld(maanden(n)), VANDAAG);
      const c = b.categorie('c-hobby');
      if (!c) throw new Error('c-hobby');
      return laagVan(b, c);
    };
    expect(met(1)).toEqual({ laag: 'niet-maandelijks', bron: 'geschat' });
    expect(met(4)).toEqual({ laag: 'niet-maandelijks', bron: 'geschat' });
    expect(met(5)).toEqual({ laag: 'flexibel', bron: 'geschat' });
    // De voorgestelde laag gaat altijd voor.
    expect(laagVan(new Boek(maakWereld([uit('c-wonen', '2026-03-01', 1_000)]), VANDAAG), cat('c-wonen'))).toEqual({
      laag: 'vast',
      bron: 'voorstel',
    });
  });
});

describe('budget', () => {
  const tx = [
    uit('c-wonen', '2026-09-01', 100_000),
    uit('c-hobby', '2026-09-10', 5_000),
    uit('c-wonen', '2026-10-01', 100_000),
    uit('c-hobby', '2026-10-12', 7_000),
    boeking('hoofd', '2026-10-13', 1_000, { category: 'c-hobby' }),
    uit('c-sparen', '2026-10-20', 20_000),
    boeking('hoofd', '2026-10-24', 280_000, { category: 'c-salaris' }),
    uit('c-oud', '2026-10-25', 300),
    ...overboeking('hoofd', 'buffer', '2026-10-26', 50_000),
    uit('c-wonen', '2026-11-01', 100_000),
  ];
  const budget: BudgetRuw = {
    soort: 'envelope',
    maanden: [
      {
        maand: '2026-09',
        regels: [
          { categorie: 'c-wonen', begroot: 100_000, besteed: -100_000, saldo: 0 },
          { categorie: 'c-hobby', begroot: 5_000, besteed: -5_000, saldo: 0 },
        ],
      },
      {
        maand: '2026-10',
        regels: [
          { categorie: 'c-wonen', begroot: 100_000, besteed: -100_000, saldo: 0 },
          { categorie: 'c-hobby', begroot: 10_000, besteed: -6_000, saldo: 4_000 },
          { categorie: 'c-sparen', begroot: 20_000, besteed: -20_000, saldo: 0 },
          { categorie: 'c-aflossing', begroot: -500, besteed: 0, saldo: -500 },
        ],
      },
      { maand: '2026-12', regels: [{ categorie: 'c-hobby', begroot: 8_000, besteed: 0, saldo: 8_000 }] },
    ],
  };
  const boek = new Boek(maakWereld(tx, budget), VANDAAG);
  const b = bouwBudget(boek, { van: '2026-09', maanden: 3 });

  it('toont maanden vóór de planstart zonder plan, en daarna begroot en wat er over is', () => {
    expect(PLANSTART).toBe('2026-10');
    expect(b.maanden).toEqual([
      { maand: '2026-09', lopend: false, plan: false },
      { maand: '2026-10', lopend: false, plan: true },
      { maand: '2026-11', lopend: true, plan: true },
    ]);
    // Hobby kost in twee van de twaalf maanden geld: geschat als niet-maandelijks.
    const hobby = b.lagen
      .find((l) => l.laag === 'niet-maandelijks')
      ?.groepen.flatMap((g) => g.categorieen)
      .find((c) => c.id === 'c-hobby');
    expect(hobby?.cellen).toEqual([
      { begroot: null, besteed: 5_000, over: null },
      { begroot: 10_000, besteed: 6_000, over: 4_000 },
      // November heeft geen budgetmaand in Actual: dan is er ook geen plan om tegen af te zetten.
      { begroot: null, besteed: 0, over: null },
    ]);
  });

  it('zet de lagen in vaste volgorde en sparen apart', () => {
    expect(b.lagen.map((l) => l.laag)).toEqual(['vast', 'niet-maandelijks', 'flexibel', 'sparen']);
    expect(b.lagen.find((l) => l.laag === 'sparen')?.totaal[1]).toEqual({ begroot: 20_000, besteed: 20_000, over: 0 });
  });

  it('telt uitgaven precies zoals het Dashboard, ook een verborgen categorie met iets erop', () => {
    const analyse = analyseer(boek);
    expect(b.uitgaven.map((c) => c.besteed)).toEqual(
      ['2026-09', '2026-10', '2026-11'].map((m) => analyse.totalen.get(m)?.uit ?? 0),
    );
    expect(b.inkomen[1]).toEqual({ begroot: null, ontvangen: 280_000 });
    const verborgen = b.lagen.flatMap((l) => l.groepen.flatMap((g) => g.categorieen)).find((c) => c.id === 'c-oud');
    expect(verborgen?.cellen[1]?.besteed).toBe(300);
  });

  it('noemt wat het budget in Actual onbetrouwbaar maakt', () => {
    expect(budgetGezondheid(boek)).toEqual({ negatieveBegrotingen: 1, vooruitBegroot: 1, gespiegeldeMaanden: 1 });
    expect(b.gezondheid).toEqual(budgetGezondheid(boek));
  });

  it('telt bij een tracking-budget het plan niet als vooruit begroot', () => {
    const tracking = new Boek(maakWereld(tx, { ...budget, soort: 'tracking' }), VANDAAG);
    expect(budgetGezondheid(tracking).vooruitBegroot).toBe(0);
  });

  it('werkt zonder budget in de bron en met een tracking-budget voor inkomen', () => {
    const zonder = bouwBudget(new Boek(maakWereld(tx), VANDAAG), { van: '2026-10' });
    expect(zonder.soort).toBeNull();
    expect(zonder.uitgaven[0]?.begroot).toBeNull();
    const tracking = bouwBudget(
      new Boek(
        maakWereld(tx, {
          soort: 'tracking',
          maanden: [{ maand: '2026-10', regels: [{ categorie: 'c-salaris', begroot: 275_000, besteed: 0, saldo: 0 }] }],
        }),
        VANDAAG,
      ),
      { van: '2026-10' },
    );
    expect(tracking.inkomen[0]).toEqual({ begroot: 275_000, ontvangen: 280_000 });
  });
});

describe('budget bij willekeurige boekingen', () => {
  const ids = ['c-wonen', 'c-aflossing', 'c-sparen', 'c-hobby', 'c-oud', 'c-salaris', null] as const;
  it('laag-, groeps- en categorietotalen tellen op tot de uitgaven van het Dashboard', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            categorie: fc.constantFrom(...ids),
            dagen: fc.integer({ min: -120, max: 5 }),
            bedrag: fc.integer({ min: -200_000, max: 200_000 }),
            rekening: fc.constantFrom('hoofd', 'betaal', 'pensioen'),
          }),
          { maxLength: 50 },
        ),
        (lijst) => {
          const boek = new Boek(
            maakWereld(
              lijst.map((x) => boeking(x.rekening, plusDagen(VANDAAG, x.dagen), x.bedrag, { category: x.categorie })),
            ),
            VANDAAG,
          );
          const b = bouwBudget(boek, { van: '2026-08', maanden: 4 });
          const analyse = analyseer(boek);
          b.maanden.forEach((m, i) => {
            expect(b.uitgaven[i]?.besteed).toBe(analyse.totalen.get(m.maand)?.uit ?? 0);
            for (const l of b.lagen) {
              const groepen = l.groepen.reduce((s, g) => s + (g.totaal[i]?.besteed ?? 0), 0);
              expect(groepen).toBe(l.totaal[i]?.besteed);
              for (const g of l.groepen) {
                expect(g.categorieen.reduce((s, c) => s + (c.cellen[i]?.besteed ?? 0), 0)).toBe(g.totaal[i]?.besteed);
              }
            }
            expect(b.inkomen[i]?.ontvangen).toBe(analyse.totalen.get(m.maand)?.in ?? 0);
          });
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('budgetvoorstel', () => {
  // Vandaag 20 november: basis is mei t/m oktober (zes volle maanden), het jaar november 2025 t/m oktober.
  const zesMaanden = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
  const tx = [
    ...zesMaanden.map((m) => uit('c-wonen', `${m}-01`, 100_000)),
    ...zesMaanden.map((m, i) => uit('c-hobby', `${m}-10`, 4_000 + i * 100)),
    uit('c-hobby', '2026-07-11', 60_000),
    ...zesMaanden.map((m) => boeking('hoofd', `${m}-24`, 280_000, { category: 'c-salaris' })),
    ...zesMaanden.map((m) => uit('c-sparen', `${m}-25`, 25_000)),
    // Eenmalig: telt niet mee.
    boeking('hoofd', '2026-08-15', -90_000, { category: 'c-hobby', notes: 'Fiets #eenmalig' }),
    // Lopende maand: telt niet mee in de basis.
    uit('c-wonen', '2026-11-01', 999_999),
  ];
  const boek = new Boek(maakWereld(tx), VANDAAG);
  const eigen = new Map<string, BudgetLaag>([['c-aflossing', 'niet-maandelijks']]);
  const v = budgetVoorstel(boek, eigen);

  it('neemt zes volle maanden vóór deze maand als basis, en plant twaalf maanden vanaf de planstart', () => {
    expect(v.basis).toEqual({ van: '2026-05', tot: '2026-10', maanden: 6, jaarVan: '2025-11' });
    expect(v.plan).toEqual({ van: '2026-10', tot: '2027-09' });
  });

  it('middelt per categorie zonder eenmalige uitgaven, en rondt af op € 5', () => {
    const vast = v.lagen.find((l) => l.laag === 'vast')?.categorieen[0];
    expect(vast).toMatchObject({ id: 'c-wonen', gemiddeld: 100_000, voorstel: 100_000, maandenActief: 6 });
    const hobby = v.lagen.find((l) => l.laag === 'flexibel')?.categorieen.find((c) => c.id === 'c-hobby');
    // (4.000 + … + 4.500 + 60.000) / 6 = 14.250 → € 142,50 wordt € 145.
    expect(hobby).toMatchObject({ gemiddeld: 14_250, voorstel: 14_500 });
    expect(v.eenmalig).toBe(1);
  });

  it('spreidt een niet-maandelijkse uitgave over een heel jaar', () => {
    const b = new Boek(maakWereld([...tx, uit('c-aflossing', '2026-01-15', 120_000)]), VANDAAG);
    const nm = budgetVoorstel(b, eigen).lagen.find((l) => l.laag === 'niet-maandelijks')?.categorieen[0];
    expect(nm).toMatchObject({ id: 'c-aflossing', gemiddeld: 10_000, voorstel: 10_000, maandenActief: 0 });
  });

  it('telt inkomen, uitgaven, sparen en de ruimte die overblijft', () => {
    expect(v.inkomen).toBe(280_000);
    expect(v.sparen).toBe(25_000);
    expect(v.uitgaven).toBe(v.lagen.filter((l) => l.laag !== 'sparen').reduce((s, l) => s + l.totaal, 0));
    expect(v.ruimte).toBe(280_000 - v.uitgaven - 25_000);
  });

  it('rondt nooit onder nul af', () => {
    expect(rondAf(-1_000)).toBe(0);
    expect(rondAf(249)).toBe(0);
    expect(rondAf(250)).toBe(500);
    expect(rondAf(14_250)).toBe(14_500);
  });
});

describe('budgetconcept', () => {
  it('telt jouw eigen bedrag en laag mee in het voorstel, en laat het voorstel zelf zien', () => {
    const tx = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map((m) =>
      uit('c-hobby', `${m}-10`, 6_000),
    );
    const boek = new Boek(maakWereld(tx), VANDAAG);
    const v = budgetVoorstel(
      boek,
      new Map<string, BudgetLaag>([['c-hobby', 'niet-maandelijks']]),
      new Map([['c-hobby', 2_500]]),
    );
    const laag = v.lagen.find((l) => l.laag === 'niet-maandelijks');
    expect(laag?.categorieen[0]).toMatchObject({
      id: 'c-hobby',
      laagBron: 'eigen',
      laagVoorstel: 'flexibel',
      // In de laag niet-maandelijks telt het gemiddelde over twaalf maanden: 6 × € 60 / 12.
      voorstel: 3_000,
      eigen: 2_500,
      bedrag: 2_500,
      lagenMogelijk: ['vast', 'niet-maandelijks', 'flexibel', 'zakelijk'],
    });
    expect(laag?.totaal).toBe(2_500);
  });

  it('bewaart in een bestand, overleeft een herstart en schrijft nooit over een onleesbaar bestand', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-concept-'));
    try {
      const pad = path.join(map, 'budget-concept.json');
      const c = new BudgetConcept(pad);
      c.zet('c-hobby', { laag: 'vast', bedrag: 1_000 });
      c.zet('c-wonen', { bedrag: 90_000 });
      c.zet('c-hobby', { bedrag: null });
      const opnieuw = new BudgetConcept(pad);
      expect([...opnieuw.lagen()]).toEqual([['c-hobby', 'vast']]);
      expect([...opnieuw.bedragen()]).toEqual([['c-wonen', 90_000]]);
      opnieuw.wis();
      expect([...new BudgetConcept(pad).bedragen()]).toEqual([]);
      fs.writeFileSync(pad, '{kapot');
      const kapot = new BudgetConcept(pad);
      expect(kapot.probleem).toMatch(/niet te lezen/);
      expect(() => kapot.zet('c-hobby', { bedrag: 1 })).toThrow(HttpFout);
      expect(fs.readFileSync(pad, 'utf8')).toBe('{kapot');
    } finally {
      fs.rmSync(map, { recursive: true, force: true });
    }
  });
});
