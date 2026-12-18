import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bouwGeschiedenis, moetNakijken, TE_BEOORDELEN, teBeoordelen } from '../src/domein/nakijken';
import { betaler, boeking, categorie, overboeking, VANDAAG, wereld } from './hulp';

const ah = (date: string, amount: number, category: string | null, bank = 'ALBERT HEIJN 1079 ROTTERDAM NLD') =>
  boeking('hoofd', date, amount, { imported_payee: bank, category });

function opzet() {
  const twijfel = ah('2026-09-20', -1_500, 'c-twijfel', 'AH TO GO 5512 UTRECHT');
  const leeg = ah('2026-09-25', -2_000, null);
  const persoon = boeking('hoofd', '2026-09-26', -5_000, {
    imported_payee: 'J. de Vries NL91ABNA0417164300',
    category: null,
  });
  const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-10', 10_000);
  const tx = [
    ah('2026-08-01', -1_000, 'c-eten'),
    ah('2026-08-08', -1_200, 'c-eten'),
    ah('2026-08-15', -900, 'c-huur'),
    ah('2026-08-20', 500, 'c-salaris'),
    boeking('hoofd', '2026-08-02', -3_000, { imported_payee: 'AH XL 3311 AMSTERDAM', category: 'c-eten' }),
    boeking('hoofd', '2026-07-02', -70_000, { imported_payee: 'Woonstad Rotterdam', category: 'c-huur' }),
    twijfel,
    leeg,
    persoon,
    uit,
    in_,
  ];
  const snapshot = wereld(tx);
  snapshot.categories.push(categorie('c-twijfel', TE_BEOORDELEN, 'g-vast'));
  snapshot.payees.push(betaler('p-x', 'X'));
  return { boek: new Boek(snapshot, VANDAAG), twijfel, leeg, persoon, uit };
}

describe('nakijken', () => {
  it('kijkt "Te beoordelen" en lege categorieën na, nooit overboekingen of ingedeelde transacties', () => {
    const { boek, twijfel, leeg, persoon, uit } = opzet();
    expect(moetNakijken(boek, twijfel)).toBe(true);
    expect(moetNakijken(boek, leeg)).toBe(true);
    expect(moetNakijken(boek, uit)).toBe(false);
    expect(teBeoordelen(boek, null).map((t) => t.id)).toEqual([persoon.id, leeg.id, twijfel.id]);
    expect(teBeoordelen(boek, '2026-09-21').map((t) => t.id)).toEqual([persoon.id, leeg.id]);
  });

  it('stelt voor wat dezelfde tegenpartij in dezelfde richting meestal kreeg', () => {
    const { boek, leeg, persoon } = opzet();
    const g = bouwGeschiedenis(boek);
    expect(g.voorstel(leeg)).toEqual({ categorieId: 'c-eten', categorie: 'Boodschappen', keer: 2, van: 3 });
    expect(g.voorstel(persoon)).toBeNull();
    // Geld dat binnenkomt van dezelfde partij is iets anders.
    const terug = ah('2026-09-27', 700, null);
    expect(bouwGeschiedenis(new Boek(wereld([...boek.snapshot.tx, terug]), VANDAAG)).voorstel(terug)).toMatchObject({
      categorie: 'Salaris',
    });
  });

  it('kijkt een transactie met "telt niet mee" niet meer na: die heeft geen categorie nodig', () => {
    const { boek, leeg } = opzet();
    const snapshot = structuredClone(boek.snapshot);
    const t = snapshot.tx.find((x) => x.id === leeg.id);
    if (t) t.notes = 'lening van broer #nietmeetellen';
    const nieuw = new Boek(snapshot, VANDAAG);
    expect(moetNakijken(nieuw, nieuw.tx.find((x) => x.id === leeg.id) as never)).toBe(false);
    expect(nieuw.soort(nieuw.tx.find((x) => x.id === leeg.id) as never)).toBe('intern');
  });
});
