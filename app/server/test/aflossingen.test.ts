import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bepaalVermogen } from '../src/domein/rekeningen';
import { indexVan } from '../src/domein/transacties';
import { boeking, categorie, groep, rekening, wereld } from './hulp';

function opzet() {
  const snapshot = wereld([
    boeking('klarna', '2026-09-30', -12_711, { starting_balance_flag: true }),
    boeking('duo', '2026-09-01', -6_272_296, { starting_balance_flag: true }),
    // Vóór de stand: zit al in de stand, telt niet nog eens.
    boeking('hoofd', '2026-09-22', -645, { category: 'c-bnpl', imported_payee: 'Klarna Bank AB' }),
    // Na de stand: verlaagt de schuld.
    boeking('hoofd', '2026-10-01', -6_033, { category: 'c-bnpl', imported_payee: 'Klarna Bank AB' }),
    // Zelfde categorie, andere partij: hoort niet bij Klarna.
    boeking('hoofd', '2026-10-01', -2_000, { category: 'c-bnpl', imported_payee: 'Riverty' }),
    boeking('hoofd', '2026-09-15', -18_000, { category: 'c-duo', imported_payee: 'DUO Hoofdrekening' }),
  ]);
  snapshot.accounts.push(
    rekening('klarna', 'Klarna (achteraf betalen)', { offbudget: true }),
    rekening('duo2', 'Freo', { offbudget: true }),
  );
  snapshot.groups.push(groep('g-schuld', 'Schulden & aflossingen'));
  snapshot.categories.push(
    categorie('c-bnpl', 'Achteraf betalen', 'g-schuld'),
    categorie('c-duo', 'Studieschuld', 'g-schuld'),
  );
  return new Boek(snapshot, '2026-10-02');
}

describe('schulden die de app zelf bijwerkt', () => {
  it('verlaagt de schuld met elke aflossing na de laatste bekende stand', () => {
    const boek = opzet();
    expect(boek.saldo('klarna')).toBe(-12_711 + 6_033);
    expect(boek.afgeleidVan('klarna')).toEqual({ sinds: '2026-09-30', aantal: 1, bedrag: 6_033 });
    expect(boek.saldo('duo')).toBe(-6_272_296 + 18_000);
    expect(boek.afgeleidVan('duo')).toEqual({ sinds: '2026-09-01', aantal: 1, bedrag: 18_000 });
    // Een schuld zonder stand blijft zoals hij is.
    expect(boek.afgeleidVan('duo2')).toBeNull();
  });

  it('laat de uitgave op de betaalrekening staan en telt de afgeleide boeking nergens als uitgave', () => {
    const boek = opzet();
    const afgeleid = boek.tx.filter((t) => boek.isAfgeleid(t));
    expect(afgeleid).toHaveLength(2);
    expect(afgeleid.every((t) => boek.soort(t) === 'intern' && !boek.kanIndelen(t))).toBe(true);
    expect(boek.saldo('hoofd')).toBe(-645 - 6_033 - 2_000 - 18_000);
  });

  it('toont afgeleide boekingen niet als transactie, en neemt ze wel mee in het vermogen', () => {
    const boek = opzet();
    expect(
      indexVan(boek)
        .zoek({ limit: 100 })
        .rijen.some((r) => r.id.startsWith('~')),
    ).toBe(false);
    const v = bepaalVermogen(boek);
    expect(v.rekeningen.find((r) => r.id === 'klarna')?.saldo).toBe(-12_711 + 6_033);
  });
});
