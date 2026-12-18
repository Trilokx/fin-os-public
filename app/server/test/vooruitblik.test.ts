import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { plusMaanden } from '../src/domein/datum';
import { bouwVooruitblik } from '../src/domein/vooruitblik';
import { boeking, categorie, wereld } from './hulp';

const VANDAAG = '2026-10-01';
const maanden = Array.from({ length: 6 }, (_, i) => plusMaanden('2026-09', i - 5));

function boek() {
  const tx = [
    boeking('hoofd', '2026-03-15', 200_000, { starting_balance_flag: true }),
    ...maanden.flatMap((m, i) => [
      boeking('hoofd', `${m}-24`, 300_000, { category: 'c-salaris', imported_payee: 'Werkgever BV' }),
      boeking('hoofd', `${m}-01`, -100_000, {
        category: 'c-huur',
        imported_payee: 'Verhuurder',
        notes: 'Machtiging ID: M-1 Incassant ID: NL11ZZZ0011 Doorlopende incasso',
      }),
      // Wisselende boodschappen: geen vaste last.
      boeking('hoofd', `${m}-10`, -(10_000 + i * 7_000), { category: 'c-eten', imported_payee: `Winkel ${i}` }),
    ]),
    // Eenmalig: telt niet mee in de gewone maand.
    boeking('hoofd', '2026-08-12', -500_000, { category: 'c-eten', notes: '#eenmalig' }),
  ];
  return new Boek(wereld(tx, { categories: [...wereld([]).categories, categorie('c-x', 'X', 'g-vast')] }), VANDAAG);
}

describe('de vooruitblik', () => {
  it('rekent een gewone maand zonder eenmalige uitgaven', () => {
    const v = bouwVooruitblik(boek());
    expect(v.gewoneMaand).toMatchObject({ in: 300_000, maanden: 6 });
    // Huur 1.000 plus gemiddeld 275 boodschappen; de eenmalige 5.000 niet.
    expect(v.gewoneMaand?.uit).toBe(127_500);
    expect(v.gewoneMaand?.over).toBe(172_500);
  });

  it('legt de vaste posten op hun datum en verdeelt de gewone uitgaven over de dagen', () => {
    const v = bouwVooruitblik(boek());
    const b = v.betaal;
    // De huur van vandaag en het salaris van de 24e; die van 1 november valt buiten de 30 dagen.
    expect(b).toMatchObject({ posten: 2, vastIn: 300_000, vastUit: 100_000, gewoneUitgaven: 27_500 });
    expect(b.over30).toBe(b.nu + 300_000 - 100_000 - 27_500);
    // Het laagste punt ligt vlak voor het salaris.
    expect(b.laagsteOp).toBe('2026-10-23');
    expect(b.laagste).toBe(Math.round(b.nu - 100_000 - (27_500 * 22) / 30));
  });

  it('weet zonder geschiedenis niets van een gewone maand', () => {
    const v = bouwVooruitblik(new Boek(wereld([]), VANDAAG));
    expect(v.gewoneMaand).toBeNull();
    expect(v.betaal).toMatchObject({ nu: 0, laagste: 0, posten: 0 });
  });
});
