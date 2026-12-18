import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bouwKalender } from '../src/domein/kalender';
import { boeking, overboeking, wereld } from './hulp';

const VANDAAG = '2026-09-15';

function opzet() {
  const tx = [
    boeking('hoofd', '2026-08-20', 100_000, { category: 'c-salaris' }),
    boeking('hoofd', '2026-09-01', -50_000, { category: 'c-huur' }),
    boeking('hoofd', '2026-09-03', -1_250, { category: 'c-eten' }),
    boeking('hoofd', '2026-09-03', -750, { category: 'c-eten' }),
    boeking('betaal', '2026-09-10', 20_000, { category: 'c-salaris' }),
    ...overboeking('hoofd', 'buffer', '2026-09-12', 5_000),
    // Na vandaag: telt niet als werkelijk.
    boeking('hoofd', '2026-09-20', -9_999, { category: 'c-eten' }),
  ];
  return new Boek(wereld(tx), VANDAAG);
}

describe('kalender', () => {
  it('toont per dag binnen, uit en het saldo van de betaalrekeningen aan het eind van de dag', () => {
    const k = bouwKalender(opzet(), new Map(), '2026-09');
    expect(k.dagen).toHaveLength(30);
    const dag = (d: number) => k.dagen[d - 1];
    expect(dag(1)).toMatchObject({ uit: 50_000, saldo: 50_000, geschat: false });
    expect(dag(3)).toMatchObject({ uit: 2_000, aantal: 2, saldo: 48_000 });
    expect(dag(10)).toMatchObject({ in: 20_000, saldo: 68_000 });
    // Een overboeking naar de buffer is geen uitgave, maar verlaagt wel het saldo van de betaalrekeningen.
    expect(dag(12)).toMatchObject({ uit: 0, saldo: 63_000 });
    expect(k.totaal).toEqual({ in: 20_000, uit: 52_000 });
    expect(k.vorige).toBe('2026-08');
  });

  it('verwacht na vandaag het saldo uit de vooruitblik, en zegt dat het een schatting is', () => {
    const k = bouwKalender(opzet(), new Map(), '2026-09');
    const morgen = k.dagen[15];
    expect(morgen).toMatchObject({ datum: '2026-09-16', geschat: true, in: 0, uit: 0 });
    expect(morgen?.saldo).not.toBeNull();
    expect(k.laagste).not.toBeNull();
  });

  it('kan een maand vooruit binnen de projectie, maar niet verder', () => {
    const k = bouwKalender(opzet(), new Map(), '2026-10');
    expect(k.dagen.every((d) => d.geschat)).toBe(true);
    expect(k.dagen.find((d) => d.datum === '2026-10-15')?.saldo).not.toBeNull();
    expect(k.dagen.find((d) => d.datum === '2026-10-31')?.saldo).toBeNull();
    expect(k.volgende).toBeNull();
  });
});
