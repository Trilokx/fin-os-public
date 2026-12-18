import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { maakRij } from '../src/domein/transacties';
import { boeking, rekening, wereld } from './hulp';

const VANDAAG = '2026-09-30';
const ing = (datum: string, bedrag: number) =>
  boeking('hoofd', datum, -bedrag, { imported_payee: 'PayPal Europe S.a.r.l. et Cie S.C.A' });
const pp = (datum: string, bedrag: number, winkel: string) => boeking('pp', datum, -bedrag, { imported_payee: winkel });

function boek() {
  const tx = [
    ing('2026-06-10', 999), // vóór de PayPal-gegevens: niet te herleiden
    pp('2026-07-01', 1_499, 'Netflix International'),
    ing('2026-07-03', 1_499),
    pp('2026-08-05', 2_000, 'Steam'),
    pp('2026-08-06', 2_000, 'Bol.com'),
    ing('2026-08-06', 2_000), // twee PayPal-betalingen van € 20: de dichtstbijzijnde
    ing('2026-08-20', 2_000), // de andere is al vergeven en te ver weg
    ing('2026-09-01', 4_200), // geen PayPal-betaling met dit bedrag
  ];
  const s = wereld(tx);
  s.accounts.push(rekening('pp', 'PayPal', { offbudget: true }));
  return new Boek(s, VANDAAG);
}

describe('betalingen via PayPal', () => {
  it('koppelt een afschrijving aan de PayPal-betaling met hetzelfde bedrag binnen zeven dagen, elk maar één keer', () => {
    const b = boek();
    const k = b.payPalKoppeling();
    expect(k.vanaf).toBe('2026-07-01');
    expect([...k.winkel.values()]).toEqual(['Netflix International', 'Bol.com']);
    expect(k).toMatchObject({ zonder: 2, zonderTotaal: 6_200, ouder: 1 });
  });

  it('toont de winkel als naam, met de banktekst van PayPal eronder', () => {
    const b = boek();
    const rij = maakRij(b, b.tx.find((t) => t.date === '2026-07-03' && t.account === 'hoofd') as never);
    expect(rij.naam).toBe('Netflix International');
    expect(rij.bank).toMatch(/PayPal/);
    const zonder = maakRij(b, b.tx.find((t) => t.date === '2026-09-01') as never);
    expect(zonder.naam).toMatch(/PayPal/);
  });

  it('heeft zonder PayPal-rekening niets te koppelen', () => {
    const b = new Boek(wereld([ing('2026-07-03', 1_499)]), VANDAAG);
    expect(b.payPalKoppeling()).toMatchObject({ vanaf: null, zonder: 0, ouder: 1 });
  });

  it('zegt waarom een afschrijving een winkelnaam kreeg', () => {
    const b = boek();
    const rij = maakRij(b, b.tx.find((t) => t.date === '2026-07-03' && t.account === 'hoofd') as never);
    expect(rij.herkomst).toBe(
      'Winkelnaam uit je PayPal-rekening: daar staat een betaling aan Netflix International met hetzelfde bedrag, 2 dagen eerder.',
    );
    expect(maakRij(b, b.tx.find((t) => t.date === '2026-09-01') as never).herkomst).toBeNull();
  });

  it('kiest niet tussen twee PayPal-betalingen die even goed passen, en zegt dat', () => {
    const s = wereld([pp('2026-07-01', 500, 'Spotify'), pp('2026-07-05', 500, 'Steam'), ing('2026-07-03', 500)]);
    s.accounts.push(rekening('pp', 'PayPal', { offbudget: true }));
    const b = new Boek(s, VANDAAG);
    const t = b.tx.find((x) => x.account === 'hoofd') as never;
    expect(b.payPalWinkel(t)).toBeNull();
    expect(b.payPalKoppeling().twijfel.get((t as { id: string }).id)).toEqual({
      winkels: ['Spotify', 'Steam'],
      reden: 'even-dichtbij',
    });
    expect(maakRij(b, t).herkomst).toBe(
      'Niet gekoppeld: in PayPal passen Spotify en Steam even goed (zelfde bedrag, even dichtbij).',
    );
  });
});
