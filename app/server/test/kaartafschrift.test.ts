import { describe, expect, it } from 'vitest';
import { Boek, KAARTAFSCHRIFT } from '../src/domein/boek';
import { maakRij } from '../src/domein/transacties';
import { boeking, overboeking, wereld } from './hulp';

const VANDAAG = '2026-12-31';

/** Kaartregels ingelezen van 14 sep tot 23 sep; aflossingen via een overboeking naar de kaart en via de banktekst. */
function boek() {
  const tx = [
    boeking('kaart', '2026-09-14', -2_000, { category: 'c-eten', imported_id: 'cc-1' }),
    boeking('kaart', '2026-09-23', -3_000, { category: 'c-eten', imported_id: 'cc-2' }),
    // Vóór de kaartregels: alleen de aflossing is bekend.
    boeking('hoofd', '2024-05-03', -40_000, { imported_payee: 'Betaling naar creditcard 1234', category: 'c-huur' }),
    // Kort na de kaartregels: die periode is ingelezen, dus intern.
    ...overboeking('hoofd', 'kaart', '2026-10-03', 5_000),
    // Ruim na de laatste kaartregel: niets ingelezen, dus het afschrift telt als uitgave.
    ...overboeking('hoofd', 'kaart', '2026-11-03', 7_000),
  ];
  return new Boek(wereld(tx), VANDAAG);
}

describe('het creditcardafschrift als uitgave', () => {
  it('telt een aflossing als uitgave alleen als er in de 35 dagen ervoor geen kaartregels zijn', () => {
    const b = boek();
    const soort = (datum: string) => b.soort(b.tx.find((t) => t.date === datum && t.account === 'hoofd') as never);
    expect(soort('2024-05-03')).toBe('uit');
    expect(soort('2026-10-03')).toBe('intern');
    expect(soort('2026-11-03')).toBe('uit');
    // De tegenboeking op de kaart blijft een overboeking: niets telt dubbel.
    expect(b.soort(b.tx.find((t) => t.date === '2026-11-03' && t.account === 'kaart') as never)).toBe('intern');
  });

  it('toont het als eigen categorie die je niet kunt wijzigen', () => {
    const b = boek();
    const t = b.tx.find((x) => x.date === '2026-11-03' && x.account === 'hoofd');
    const rij = maakRij(b, t as never);
    expect(rij).toMatchObject({ categorie: KAARTAFSCHRIFT.naam, groep: 'Creditcard', soort: 'uit', indeelbaar: false });
    expect(b.isKaartAfschrift(t as never)).toBe(true);
  });

  it('doet niets zonder creditcard in de indeling', () => {
    const s = wereld([boeking('hoofd', '2024-05-03', -40_000, { imported_payee: 'Betaling naar creditcard' })]);
    s.accounts = s.accounts.filter((a) => a.id !== 'kaart');
    const b = new Boek(s, VANDAAG);
    expect(b.soort(b.tx[0] as never)).toBe('geen');
  });
});
