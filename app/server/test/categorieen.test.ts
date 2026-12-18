import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { categorieVergelijking } from '../src/domein/categorieen';
import { analyseer } from '../src/domein/maanden';
import type { Snapshot, Transaction } from '../src/domein/types';
import { boeking, categorie, overboeking, wereld } from './hulp';

const vergelijk = (tx: Transaction[], vandaag: string, extra: Partial<Snapshot> = {}) => {
  const boek = new Boek(wereld(tx, extra), vandaag);
  return categorieVergelijking(boek, analyseer(boek));
};

/** Een eerste boeking in mei, zodat juni, juli en augustus volle maanden zijn. */
const anker = boeking('hoofd', '2026-05-15', 1_000, { category: 'c-salaris' });

describe('categorieVergelijking', () => {
  it('vergelijkt met het gemiddelde tot dezelfde dag in de voorgaande volle maanden', () => {
    const r = vergelijk(
      [
        anker,
        // Juni: 1.000 tot en met de tiende, daarna nog 3.000 die niet meetelt op de tiende.
        boeking('hoofd', '2026-06-05', -1_000, { category: 'c-eten' }),
        boeking('hoofd', '2026-06-20', -3_000, { category: 'c-eten' }),
        boeking('hoofd', '2026-07-08', -2_000, { category: 'c-eten' }),
        boeking('hoofd', '2026-09-03', -1_500, { category: 'c-eten' }),
        boeking('hoofd', '2026-09-09', -700, { category: 'c-eten' }),
        boeking('hoofd', '2026-06-01', -110_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-07-01', -110_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-08-01', -110_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-09-01', -110_000, { category: 'c-huur' }),
      ],
      '2026-09-10',
    );
    expect(r.maand).toBe('2026-09');
    expect(r.gemiddeldeMaanden).toBe(3);
    expect(r.rijen).toEqual([
      { id: 'c-huur', naam: 'Huur', groep: 'Vast', dezeMaand: 110_000, gemiddeld: 110_000 },
      // Juni 1.000, juli 2.000 en augustus 0, gedeeld door drie.
      { id: 'c-eten', naam: 'Boodschappen', groep: 'Vast', dezeMaand: 2_200, gemiddeld: 1_000 },
    ]);
    expect(r.overig).toBe(0);
  });

  it('heeft niets om mee te vergelijken zolang er geen voorgaande volle maand is', () => {
    const r = vergelijk(
      [
        boeking('hoofd', '2026-09-01', -110_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-09-05', -900, { category: 'c-eten' }),
      ],
      '2026-09-10',
    );
    expect(r.gemiddeldeMaanden).toBe(0);
    expect(r.rijen.map((x) => x.gemiddeld)).toEqual([null, null]);
  });

  it('telt inkomsten, overboekingen en vermogensopbouw niet als uitgave', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-04', 30_000);
    const r = vergelijk(
      [
        anker,
        boeking('hoofd', '2026-09-02', 280_000, { category: 'c-salaris' }),
        boeking('hoofd', '2026-09-03', -20_000, { category: 'c-sparen' }),
        uit,
        in_,
        boeking('hoofd', '2026-09-05', -900, { category: 'c-eten' }),
      ],
      '2026-09-10',
    );
    expect(r.rijen.map((x) => x.id)).toEqual(['c-eten']);
    expect(r.overig).toBe(0);
  });

  it('rekent een teruggave af tegen de uitgaven van dezelfde categorie', () => {
    const r = vergelijk(
      [
        boeking('hoofd', '2026-09-02', -5_000, { category: 'c-eten' }),
        boeking('hoofd', '2026-09-04', 1_500, { category: 'c-eten' }),
      ],
      '2026-09-10',
    );
    expect(r.rijen[0]).toMatchObject({ id: 'c-eten', dezeMaand: 3_500 });
  });

  it('toont de zes grootste categorieën en vat de rest samen in "overig"', () => {
    const groep = 'g-vast';
    const extra = Array.from({ length: 8 }, (_, i) => categorie(`c-${i}`, `Categorie ${i}`, groep));
    const tx = extra.map((c, i) => boeking('hoofd', '2026-09-03', -(1_000 * (i + 1)), { category: c.id }));
    const r = vergelijk(tx, '2026-09-10', { categories: extra });
    expect(r.rijen.map((x) => x.dezeMaand)).toEqual([8_000, 7_000, 6_000, 5_000, 4_000, 3_000]);
    expect(r.overig).toBe(2_000 + 1_000);
    expect(r.rijen.reduce((s, x) => s + x.dezeMaand, 0) + r.overig).toBe(36_000);
  });

  it('laat een categorie zien die je normaal gebruikt maar deze maand nog niet', () => {
    const r = vergelijk(
      [
        anker,
        boeking('hoofd', '2026-07-02', -6_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-09-03', -900, { category: 'c-eten' }),
      ],
      '2026-09-10',
    );
    const huur = r.rijen.find((x) => x.id === 'c-huur');
    expect(huur).toMatchObject({ dezeMaand: 0, gemiddeld: 2_000 });
    // Wat deze maand iets kostte staat boven wat nog niets kostte.
    expect(r.rijen.map((x) => x.id)).toEqual(['c-eten', 'c-huur']);
  });

  it('is leeg zonder uitgaven', () => {
    expect(vergelijk([], '2026-09-10')).toEqual({ maand: '2026-09', gemiddeldeMaanden: 0, rijen: [], overig: 0 });
  });
});
