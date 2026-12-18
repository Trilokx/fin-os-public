import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { geldOpRekeningen } from '../src/domein/geld';
import { boeking, VANDAAG, wereld } from './hulp';

describe('geldOpRekeningen', () => {
  const tx = [
    boeking('hoofd', '2026-08-15', 10_000, { starting_balance_flag: true }),
    boeking('hoofd', '2026-09-01', -2_000, { category: 'c-huur' }),
    boeking('hoofd', '2026-09-30', -500, { category: 'c-eten' }),
    boeking('buffer', '2026-09-15', 3_000),
    // Buiten "geld op rekeningen": pensioen staat op een rekening buiten budget.
    boeking('pensioen', '2026-09-10', 99_999),
  ];
  const boek = new Boek(wereld(tx), VANDAAG);

  it('geeft één punt per dag, van de eerste boeking tot en met vandaag', () => {
    const r = geldOpRekeningen(boek);
    expect(r?.punten[0]?.d).toBe('2026-08-15');
    expect(r?.punten.at(-1)?.d).toBe(VANDAAG);
    expect(r?.punten).toHaveLength(47);
    const datums = r?.punten.map((p) => p.d) ?? [];
    expect([...datums].sort()).toEqual(datums);
    expect(new Set(datums).size).toBe(datums.length);
  });

  it('telt betaalrekeningen, potten en creditcard, maar geen rekeningen buiten budget', () => {
    const r = geldOpRekeningen(boek);
    expect(r?.nu).toBe(10_000 - 2_000 - 500 + 3_000);
    expect(r?.punten.at(-1)?.v).toBe(r?.nu);
  });

  it('het verloop volgt de boekingen dag voor dag', () => {
    const punten = new Map(geldOpRekeningen(boek)?.punten.map((p) => [p.d, p.v]));
    expect(punten.get('2026-08-31')).toBe(10_000);
    expect(punten.get('2026-09-01')).toBe(8_000);
    expect(punten.get('2026-09-14')).toBe(8_000);
    expect(punten.get('2026-09-15')).toBe(11_000);
    expect(punten.get('2026-09-30')).toBe(10_500);
  });

  it('rekent het verschil per periode vanaf de dag ervoor', () => {
    const r = geldOpRekeningen(boek);
    const eenMaand = r?.perioden.find((p) => p.sleutel === '1M');
    expect(eenMaand).toEqual({ sleutel: '1M', vanaf: '2026-08-30', begin: 10_000, eind: 10_500, verschil: 500 });
  });

  it('begint een periode langer dan de geschiedenis op de eerste bekende dag', () => {
    const r = geldOpRekeningen(boek);
    const jaar = r?.perioden.find((p) => p.sleutel === '1J');
    expect(jaar?.vanaf).toBe('2026-08-15');
    expect(jaar?.begin).toBe(10_000);
    expect(jaar?.verschil).toBe(500);
  });

  it('geeft null zonder transacties: het saldo is dan onbekend, niet 0', () => {
    expect(geldOpRekeningen(new Boek(wereld([]), VANDAAG))).toBeNull();
    expect(geldOpRekeningen(new Boek(wereld([boeking('pensioen', '2026-09-10', 5_000)]), VANDAAG))).toBeNull();
  });

  it('geeft null zonder rekeningen uit de indeling', () => {
    const leeg = { accounts: [], categories: [], groups: [], payees: [], tx: [] };
    expect(geldOpRekeningen(new Boek(leeg, VANDAAG))).toBeNull();
  });

  it('houdt hooguit 400 punten over, maar rekent vanaf het begin', () => {
    const lang = new Boek(
      wereld([
        boeking('hoofd', '2020-01-01', 1_000_000, { starting_balance_flag: true }),
        boeking('hoofd', '2026-09-01', -1_000, { category: 'c-eten' }),
      ]),
      VANDAAG,
    );
    const r = geldOpRekeningen(lang);
    expect(r?.punten).toHaveLength(400);
    expect(r?.nu).toBe(999_000);
    expect(r?.punten[0]?.v).toBe(1_000_000);
  });
});
