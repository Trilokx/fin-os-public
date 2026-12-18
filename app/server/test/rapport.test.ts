import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { plusDagen } from '../src/domein/datum';
import { bouwKasstroom } from '../src/domein/kasstroom';
import { bouwRapport, csvBedrag, kiesPer, maakVakken, periodeBereik, rapportCsv } from '../src/domein/rapport';
import { TransactieIndex } from '../src/domein/transacties';
import { HttpFout } from '../src/fout';
import { RapportWeergaven } from '../src/weergaven';
import { betaler, boeking, overboeking, rekening, VANDAAG, wereld } from './hulp';

const eten = (datum: string, bedrag: number, extra = {}) =>
  boeking('hoofd', datum, -bedrag, { category: 'c-eten', payee: 'p-ah', ...extra });
const huur = (datum: string, bedrag: number) =>
  boeking('hoofd', datum, -bedrag, { category: 'c-huur', imported_payee: 'Woonstichting' });
const salaris = (datum: string, bedrag: number) => boeking('hoofd', datum, bedrag, { category: 'c-salaris' });

const tx = [
  salaris('2026-07-24', 280_000),
  huur('2026-07-01', 90_000),
  eten('2026-07-05', 3_000),
  salaris('2026-08-24', 280_000),
  huur('2026-08-01', 90_000),
  eten('2026-08-10', 2_000),
  eten('2026-08-11', -500),
  boeking('betaal', '2026-08-12', -1_200, { category: 'c-eten', imported_payee: 'JUMBO 1234 UTRECHT NLD' }),
  salaris('2026-09-24', 280_000),
  huur('2026-09-01', 95_000),
  eten('2026-09-02', 1_500),
  boeking('hoofd', '2026-09-10', -700),
  ...overboeking('hoofd', 'buffer', '2026-09-25', 30_000),
  boeking('hoofd', '2026-09-26', -25_000, { category: 'c-sparen' }),
];
const boek = new Boek(wereld(tx), VANDAAG);

describe('periode en vakken', () => {
  it('rekent de vaste periodes uit vanaf vandaag', () => {
    expect(periodeBereik('deze-maand', VANDAAG, {})).toEqual({ van: '2026-09-01', tot: '2026-09-30' });
    expect(periodeBereik('vorige-maand', '2026-03-15', {})).toEqual({ van: '2026-02-01', tot: '2026-02-28' });
    expect(periodeBereik('3m', VANDAAG, {})).toEqual({ van: '2026-07-01', tot: VANDAAG });
    expect(periodeBereik('12m', VANDAAG, {})).toEqual({ van: '2025-10-01', tot: VANDAAG });
    expect(periodeBereik('dit-jaar', VANDAAG, {})).toEqual({ van: '2026-01-01', tot: VANDAAG });
    expect(periodeBereik('eigen', VANDAAG, { van: '2026-01-01', tot: '2027-01-01' })).toEqual({
      van: '2026-01-01',
      tot: VANDAAG,
    });
  });

  it('weigert een onvolledige, omgekeerde of te lange eigen periode', () => {
    expect(() => periodeBereik('eigen', VANDAAG, { van: '2026-01-01' })).toThrow(HttpFout);
    expect(() => periodeBereik('eigen', VANDAAG, { van: '2026-05-01', tot: '2026-04-01' })).toThrow(
      /begint na het einde/,
    );
    expect(() => periodeBereik('eigen', VANDAAG, { van: '2026-12-01', tot: '2026-12-31' })).toThrow(/na vandaag/);
    expect(() => periodeBereik('eigen', VANDAAG, { van: '1990-01-01', tot: '2026-01-01' })).toThrow(/twintig jaar/);
  });

  it('kiest een indeling die bij de lengte past', () => {
    expect(kiesPer('2026-09-01', '2026-09-30')).toBe('dag');
    expect(kiesPer('2026-07-01', '2026-09-30')).toBe('week');
    expect(kiesPer('2025-10-01', '2026-09-30')).toBe('maand');
    expect(kiesPer('2020-01-01', '2026-09-30')).toBe('kwartaal');
  });

  it('maakt ISO-weken die op maandag beginnen, bijgesneden tot de periode', () => {
    const weken = maakVakken('2026-09-01', '2026-09-30', 'week', VANDAAG);
    expect(weken[0]).toEqual({ sleutel: '2026-W36', van: '2026-09-01', tot: '2026-09-06', lopend: false });
    expect(weken.at(-1)).toEqual({ sleutel: '2026-W40', van: '2026-09-28', tot: '2026-09-30', lopend: true });
    expect(maakVakken('2020-12-28', '2021-01-10', 'week', VANDAAG).map((w) => w.sleutel)).toEqual([
      '2020-W53',
      '2021-W01',
    ]);
  });

  it('maakt maanden, kwartalen en jaren, en weigert te veel vakken', () => {
    expect(maakVakken('2026-08-15', '2026-09-30', 'maand', VANDAAG)).toEqual([
      { sleutel: '2026-08', van: '2026-08-15', tot: '2026-08-31', lopend: false },
      { sleutel: '2026-09', van: '2026-09-01', tot: '2026-09-30', lopend: true },
    ]);
    expect(maakVakken('2025-11-01', '2026-09-30', 'kwartaal', VANDAAG).map((v) => v.sleutel)).toEqual([
      '2025-K4',
      '2026-K1',
      '2026-K2',
      '2026-K3',
    ]);
    expect(() => maakVakken('2020-01-01', '2026-09-30', 'dag', VANDAAG)).toThrow(/grotere indeling/);
  });
});

describe('uitgaven', () => {
  const r = bouwRapport(boek, { soort: 'uitgaven', periode: '3m', per: 'maand' });

  it('telt uitgaven per maand en per groep, met teruggaven verrekend', () => {
    expect(r.vakken.map((v) => v.sleutel)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(r.rijen).toEqual([{ id: 'groep:Vast', naam: 'Vast', bedrag: 275_000 + 3_000 + 2_700 + 1_500, aantal: 8 }]);
    expect(r.reeksen).toEqual([{ id: 'groep:Vast', naam: 'Vast', rol: 'deel', waarden: [93_000, 92_700, 96_500] }]);
    expect(r.totaal).toBe(282_200);
    expect(r.zonderCategorie).toEqual({ aantal: 1, bedrag: -700 });
  });

  it('komt per maand op hetzelfde uit als Kasstroom', () => {
    const k = bouwKasstroom(boek, { per: 'maand', van: '2026-07', tot: '2026-09' });
    expect(r.reeksen[0]?.waarden).toEqual(k.perioden.map((p) => p.uit));
  });

  it('verdeelt naar categorie, tegenpartij of rekening', () => {
    const cat = bouwRapport(boek, { soort: 'uitgaven', periode: '3m', groepeer: 'categorie' });
    expect(cat.rijen.map((x) => [x.naam, x.bedrag])).toEqual([
      ['Huur', 275_000],
      ['Boodschappen', 7_200],
    ]);
    const winkel = bouwRapport(boek, { soort: 'uitgaven', periode: '3m', groepeer: 'winkel' });
    expect(winkel.rijen.map((x) => x.naam)).toEqual(['Woonstichting', 'Albert Heijn', 'Jumbo']);
    const rek = bouwRapport(boek, { soort: 'uitgaven', periode: '3m', groepeer: 'rekening' });
    expect(rek.rijen.map((x) => [x.naam, x.bedrag])).toEqual([
      ['Hoofdrekening', 281_000],
      ['Betaalrekening', 1_200],
    ]);
  });

  it('filtert op rekening, categorie en tegenpartij', () => {
    expect(bouwRapport(boek, { periode: '3m', rekening: ['betaal'] }).totaal).toBe(1_200);
    expect(bouwRapport(boek, { periode: '3m', categorie: ['c-eten'] }).totaal).toBe(7_200);
    const ah = bouwRapport(boek, { periode: '3m', winkel: ['Albert Heijn'] });
    expect(ah.totaal).toBe(6_000);
    expect(ah.aantal).toBe(4);
  });

  it('houdt de zeven grootste delen apart en telt de rest samen, per vak gelijk aan het totaal', () => {
    const veel = new Boek(
      wereld(
        Array.from({ length: 10 }, (_, i) =>
          boeking('hoofd', '2026-09-05', -(1_000 + i), { category: 'c-eten', imported_payee: `Winkel ${i}` }),
        ),
        { payees: [betaler('p-x', 'x')] },
      ),
      VANDAAG,
    );
    const r2 = bouwRapport(veel, { periode: 'deze-maand', groepeer: 'winkel', per: 'maand' });
    expect(r2.reeksen).toHaveLength(8);
    expect(r2.reeksen.at(-1)).toMatchObject({ id: 'overig', naam: 'Overige', waarden: [1_000 + 1_001 + 1_002] });
    expect(r2.reeksen.reduce((s, x) => s + (x.waarden[0] ?? 0), 0)).toBe(r2.totaal);
    expect(r2.rijen).toHaveLength(10);
  });
});

describe('inkomsten en kasstroom', () => {
  it('telt inkomsten per categorie', () => {
    const r = bouwRapport(boek, { soort: 'inkomsten', periode: '3m', groepeer: 'categorie', per: 'maand' });
    expect(r.rijen).toEqual([{ id: 'c-salaris', naam: 'Salaris', bedrag: 840_000, aantal: 3 }]);
    expect(r.zonderCategorie.aantal).toBe(0);
  });

  it('geeft binnen, uit en over per vak en een sluitende sankey', () => {
    const r = bouwRapport(boek, { soort: 'kasstroom', periode: '3m', per: 'maand' });
    expect(r.reeksen.map((x) => x.id)).toEqual(['in', 'uit', 'over']);
    expect(r.reeksen[2]?.waarden).toEqual([187_000, 187_300, 183_500]);
    expect(r.totaal).toBe(840_000 - 282_200);
    expect(r.rijen).toEqual([
      { id: 'in', naam: 'Binnen', bedrag: 840_000, aantal: 3 },
      { id: 'uit', naam: 'Uit', bedrag: 282_200, aantal: 8 },
    ]);
    const erin = r.sankey?.stromen.filter((s) => s.naar === 'totaal').reduce((s, x) => s + x.bedrag, 0);
    const eruit = r.sankey?.stromen.filter((s) => s.van === 'totaal').reduce((s, x) => s + x.bedrag, 0);
    expect(erin).toBe(eruit);
  });
});

describe('vermogen', () => {
  it('geeft bezit, schuld en netto aan het eind van elk vak, niet eerder dan alle rekeningen bestonden', () => {
    const b = new Boek(
      wereld(
        [
          boeking('hoofd', '2026-07-01', 100_000, { starting_balance_flag: true }),
          boeking('duo', '2026-08-15', -500_000, { starting_balance_flag: true }),
          salaris('2026-08-24', 280_000),
          boeking('duo', '2026-09-05', 10_000),
        ],
        {
          accounts: [rekening('hoofd', 'Hoofdrekening'), rekening('duo', 'DUO', { offbudget: true })],
        },
      ),
      VANDAAG,
    );
    const r = bouwRapport(b, { soort: 'vermogen', periode: '3m', per: 'maand' });
    expect(r.vakken.map((v) => v.sleutel)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(r.reeksen).toEqual([
      { id: 'bezit', naam: 'Bezit', rol: 'bezit', waarden: [null, 380_000, 380_000] },
      { id: 'schuld', naam: 'Schuld', rol: 'schuld', waarden: [null, -500_000, -490_000] },
      { id: 'netto', naam: 'Netto', rol: 'netto', waarden: [null, -120_000, -110_000] },
    ]);
    expect(r.totaal).toBe(-110_000);
    expect(r.opmerking).toMatch(/pas bekend vanaf 15 augustus 2026/);
    expect(r.rijen.map((x) => [x.naam, x.bedrag])).toEqual([
      ['Hoofdrekening', 380_000],
      ['DUO', -490_000],
    ]);
    // Met alleen de betaalrekening is alles bekend vanaf haar eerste boeking.
    const alleen = bouwRapport(b, { soort: 'vermogen', periode: '3m', per: 'maand', rekening: ['hoofd'] });
    expect(alleen.reeksen[2]?.waarden).toEqual([100_000, 380_000, 380_000]);
  });
});

describe('rapport bij willekeurige boekingen', () => {
  const rekeningen = ['hoofd', 'betaal', 'kaart', 'buffer', 'pensioen', 'duo'] as const;
  const categorieen = [null, 'c-salaris', 'c-huur', 'c-eten', 'c-sparen'] as const;
  const boekingArb = fc.record({
    account: fc.constantFrom(...rekeningen),
    dagen: fc.integer({ min: -400, max: 10 }),
    bedrag: fc.integer({ min: -300_000, max: 300_000 }),
    categorie: fc.constantFrom(...categorieen),
  });

  it('reeksen, rijen, totaal en de transactielijst tellen altijd hetzelfde', () => {
    fc.assert(
      fc.property(
        fc.array(boekingArb, { maxLength: 50 }),
        fc.constantFrom('uitgaven', 'inkomsten'),
        fc.constantFrom('groep', 'categorie', 'winkel', 'rekening'),
        fc.constantFrom('3m', '12m', 'dit-jaar'),
        (lijst, soort, groepeer, periode) => {
          const b = new Boek(
            wereld([
              boeking('hoofd', '2025-06-01', -100, { category: 'c-eten' }),
              ...lijst.map((x) => boeking(x.account, plusDagen(VANDAAG, x.dagen), x.bedrag, { category: x.categorie })),
            ]),
            VANDAAG,
          );
          const r = bouwRapport(b, {
            soort: soort as 'uitgaven',
            groepeer: groepeer as 'groep',
            periode: periode as '3m',
          });
          const somRijen = r.rijen.reduce((s, x) => s + x.bedrag, 0);
          expect(somRijen).toBe(r.totaal);
          const alles = r.reeksen.reduce((s, x) => s + x.waarden.reduce<number>((a, w) => a + (w ?? 0), 0), 0);
          expect(alles).toBe(r.totaal);
          const l = new TransactieIndex(b).zoek({ van: r.van, tot: r.tot, limit: 1 });
          expect(r.totaal).toBe(soort === 'uitgaven' ? l.uit : l.in);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('CSV', () => {
  it('schrijft bedragen met een komma en zonder duizendtallen', () => {
    expect(csvBedrag(123_456)).toBe('1234,56');
    expect(csvBedrag(-1_250)).toBe('-12,50');
    expect(csvBedrag(5)).toBe('0,05');
    expect(csvBedrag(0)).toBe('0,00');
  });

  it('zet de tijdas en de delen onder elkaar, met puntkomma en BOM', () => {
    const r = bouwRapport(boek, { soort: 'uitgaven', periode: '3m', per: 'maand', groepeer: 'categorie' });
    const csv = rapportCsv(r);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).startsWith('Periode;Van;Tot;Huur;Boodschappen\r\n')).toBe(true);
    expect(csv).toContain('2026-08;2026-08-01;2026-08-31;900,00;27,00\r\n');
    expect(csv).toContain('Naam;Bedrag;Aantal transacties\r\nHuur;2750,00;3\r\nBoodschappen;72,00;5\r\n');
  });

  it('zet een naam met een puntkomma of aanhalingsteken tussen aanhalingstekens', () => {
    const r = bouwRapport(boek, { periode: '3m' });
    r.rijen = [{ id: 'x', naam: 'Eten; "vers"', bedrag: 100, aantal: 1 }];
    expect(rapportCsv(r)).toContain('"Eten; ""vers""";1,00;1');
  });
});

describe('opgeslagen weergaven', () => {
  const nu = () => new Date('2026-09-30T10:00:00Z');

  it('bewaart, werkt bij op naam, verwijdert en overleeft een herstart', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-weergaven-'));
    try {
      const pad = path.join(map, 'diep', 'rapport-weergaven.json');
      const w = new RapportWeergaven(pad, nu);
      const a = w.bewaar({ naam: 'Boodschappen dit jaar', vraag: { periode: 'dit-jaar', categorie: ['c-eten'] } });
      w.bewaar({ naam: 'Alles', vraag: {} });
      const bijgewerkt = w.bewaar({ naam: 'boodschappen DIT jaar', vraag: { periode: '12m' } });
      expect(bijgewerkt.id).toBe(a.id);
      const opnieuw = new RapportWeergaven(pad, nu);
      expect(opnieuw.alle().map((x) => x.naam)).toEqual(['Alles', 'boodschappen DIT jaar']);
      expect(opnieuw.alle()[1]?.vraag).toMatchObject({ periode: '12m', soort: 'uitgaven' });
      opnieuw.verwijder(a.id);
      expect(new RapportWeergaven(pad, nu).alle().map((x) => x.naam)).toEqual(['Alles']);
      expect(() => opnieuw.verwijder('bestaat-niet')).toThrow(/niet gevonden/);
      expect(fs.readdirSync(path.dirname(pad))).toEqual(['rapport-weergaven.json']);
    } finally {
      fs.rmSync(map, { recursive: true, force: true });
    }
  });

  it('schrijft niet over een onleesbaar bestand heen', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-weergaven-'));
    try {
      const pad = path.join(map, 'rapport-weergaven.json');
      fs.writeFileSync(pad, '{kapot');
      const w = new RapportWeergaven(pad, nu);
      expect(w.probleem).toMatch(/niet te lezen/);
      expect(() => w.bewaar({ naam: 'x', vraag: {} })).toThrow(HttpFout);
      expect(fs.readFileSync(pad, 'utf8')).toBe('{kapot');
    } finally {
      fs.rmSync(map, { recursive: true, force: true });
    }
  });

  it('weigert meer dan vijftig weergaven', () => {
    const w = new RapportWeergaven(null, nu);
    for (let i = 0; i < 50; i++) w.bewaar({ naam: `Weergave ${i}`, vraag: {} });
    expect(() => w.bewaar({ naam: 'Nog een', vraag: {} })).toThrow(/50 weergaven/);
    expect(w.bewaar({ naam: 'Weergave 3', vraag: { periode: '3m' } }).naam).toBe('Weergave 3');
  });
});
