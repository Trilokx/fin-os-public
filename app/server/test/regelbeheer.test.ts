import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { proefRegel, regelProef, regelsOverzicht } from '../src/domein/regelbeheer';
import {
  alsEenvoudig,
  beschrijf,
  bewerkbareVoorwaarde,
  type RuweRegel,
  regelKern,
  regelToets,
} from '../src/domein/regelmodel';
import { regelVoorbeeld } from '../src/domein/regels';
import { boeking, wereld } from './hulp';

const VANDAAG = '2026-09-30';

const regel = (extra: Partial<RuweRegel> & { patroon?: string; op?: string }): RuweRegel => ({
  id: 'r1',
  stage: null,
  conditionsOp: 'and',
  conditions: [{ field: 'imported_payee', op: extra.op ?? 'matches', value: extra.patroon ?? 'albert heijn|jumbo' }],
  actions: [{ op: 'set', field: 'category', value: 'c-eten' }],
  ...extra,
});

const tx = [
  boeking('hoofd', '2026-09-10', -2_500, { imported_payee: 'ALBERT HEIJN 1234 AMSTERDAM', category: 'c-eten' }),
  boeking('hoofd', '2026-09-11', -8_000, { imported_payee: 'Jumbo Utrecht' }),
  boeking('hoofd', '2025-01-11', -900, { imported_payee: 'JUMBO oud', category: 'c-huur' }),
  boeking('hoofd', '2026-09-12', 1_500, { imported_payee: 'Albert Heijn retour' }),
  boeking('pensioen', '2026-09-13', -100, { imported_payee: 'Albert Heijn buiten budget' }),
];
const boek = () => new Boek(wereld(tx), VANDAAG);

describe('regels evalueren zoals Actual', () => {
  it('"past bij" met het patroon en de omschrijving in kleine letters', () => {
    const toets = regelToets(regel({ patroon: 'ALBERT\\s+HEIJN' }));
    expect(toets?.(tx[0] as never)).toBe(true);
    expect(toets?.(tx[1] as never)).toBe(false);
  });

  it('telt bij een bedrag met "uitgave" alleen geld dat eruit gaat, als positief bedrag', () => {
    const r = regel({
      conditions: [
        { field: 'imported_payee', op: 'contains', value: 'albert' },
        { field: 'amount', op: 'gt', value: 1_000, options: { outflow: true } },
      ],
    });
    const toets = regelToets(r);
    expect(tx.map((t) => toets?.(t))).toEqual([true, false, false, false, false]);
    expect(beschrijf(r)).toBe('Omschrijving bevat "albert" en bedrag (uitgave) groter dan € 10,00');
  });

  it('kan een onbekende voorwaarde niet beoordelen, en een ongeldig patroon raakt niets', () => {
    expect(regelToets(regel({ conditions: [{ field: 'payee', op: 'is', value: 'p-1' }] }))).toBeNull();
    expect(tx.some((t) => regelToets(regel({ patroon: 'ah(' }))?.(t))).toBe(false);
  });

  it('herkent de bewerkbare tekstvoorwaarde en de oude eenvoudige vorm', () => {
    expect(bewerkbareVoorwaarde(regel({}))).toEqual({
      index: 0,
      veld: 'imported_payee',
      op: 'matches',
      waarde: 'albert heijn|jumbo',
    });
    expect(bewerkbareVoorwaarde(regel({ conditionsOp: 'or' }))).toBeNull();
    expect(alsEenvoudig(regel({}))).toBeNull();
    expect(alsEenvoudig(regel({ op: 'contains', patroon: 'ah' }))).toEqual({
      id: 'r1',
      tekst: 'ah',
      categorie: 'c-eten',
    });
  });
});

describe('het overzicht van de regels', () => {
  it('telt per regel wat ze raakt, recent en met een andere categorie, en vat samen', () => {
    const o = regelsOverzicht(boek(), [
      regel({}),
      regel({ id: 'r2', patroon: 'oude sportschool' }),
      regel({ id: 'r3', patroon: 'ah(' }),
      regel({ id: 'r4', stage: 'post', conditions: [{ field: 'payee', op: 'is', value: 'p-1' }] }),
    ]);
    const r1 = o.regels.find((r) => r.id === 'r1');
    // Raakt de drie binnen budget, ook de oude Jumbo en de terugbetaling; niet de rekening buiten budget.
    expect(r1).toMatchObject({ geraakt: 4, recent: 3, laatste: '2026-09-12', anders: 1, categorie: 'Boodschappen' });
    expect(o.regels.find((r) => r.id === 'r4')).toMatchObject({ fase: 'na', beoordeelbaar: false, bewerkbaar: null });
    expect(o.samenvatting).toEqual({ totaal: 4, nietRecent: 1, ongeldig: 1, nietBeoordeelbaar: 1 });
  });
});

describe('een regel proberen en aanpassen', () => {
  const metBedrag = regel({
    conditions: [
      { field: 'imported_payee', op: 'matches', value: 'albert' },
      { field: 'amount', op: 'gt', value: 1_000, options: { outflow: true } },
    ],
  });

  it('houdt de bedragvoorwaarde en fase bij het aanpassen van tekst en categorie', () => {
    const na = proefRegel({ ...metBedrag, stage: 'pre' }, { op: 'contains', waarde: 'jumbo', categorie: 'c-huur' });
    expect(na.stage).toBe('pre');
    expect(na.conditions).toEqual([
      { field: 'imported_payee', op: 'contains', value: 'jumbo' },
      { field: 'amount', op: 'gt', value: 1_000, options: { outflow: true } },
    ]);
    expect(na.actions).toEqual([{ op: 'set', field: 'category', value: 'c-huur' }]);
    expect(regelKern(na)).not.toBe(regelKern(metBedrag));
  });

  it('toont wat de aangepaste regel raakt, en welke andere regels die transacties al raken', () => {
    const p = regelProef(boek(), [metBedrag, regel({ id: 'r2', patroon: 'jumbo' })], {
      id: 'r1',
      op: 'matches',
      waarde: 'jumbo',
      categorie: 'c-eten',
    });
    expect(p).toMatchObject({ geldig: true, totaal: 1, zonderCategorie: 1, anders: 0, gelijk: 0 });
    expect(p.overlap).toEqual([{ id: 'r2', beschrijving: 'Omschrijving past bij "jumbo"', categorie: 'Boodschappen' }]);
    expect(regelProef(boek(), [], { id: null, op: 'matches', waarde: 'ah(', categorie: 'c-eten' })).toMatchObject({
      geldig: false,
      totaal: 0,
    });
  });

  it('waarschuwt bij een nieuwe regel als een bestaande patroonregel dezelfde transacties al raakt', () => {
    const v = regelVoorbeeld(boek(), 'jumbo', 'c-eten', 'Boodschappen', [], [regel({})]);
    expect(v.overlap.map((x) => x.id)).toEqual(['r1']);
  });
});
