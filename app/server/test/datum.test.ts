import { describe, expect, it } from 'vitest';
import {
  amsterdamseDatum,
  dagenInMaand,
  dagenTussen,
  dagenVerschil,
  korteDatum,
  langeDatum,
  plusDagen,
  plusMaanden,
  plusMaandenDatum,
} from '../src/domein/datum';

describe('datum', () => {
  it('kent schrikkeljaren', () => {
    expect(dagenInMaand('2024-02')).toBe(29);
    expect(dagenInMaand('2026-02')).toBe(28);
    expect(dagenInMaand('2026-09')).toBe(30);
    expect(dagenInMaand('2026-12')).toBe(31);
  });

  it('telt maanden over de jaargrens', () => {
    expect(plusMaanden('2026-01', -1)).toBe('2025-12');
    expect(plusMaanden('2026-11', 3)).toBe('2027-02');
    expect(plusMaanden('2026-09', -21)).toBe('2024-12');
  });

  it('telt dagen over maand- en jaargrenzen', () => {
    expect(plusDagen('2026-02-28', 1)).toBe('2026-03-01');
    expect(plusDagen('2026-01-01', -1)).toBe('2025-12-31');
    expect(plusDagen('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('kapt een dag af als de maand korter is', () => {
    expect(plusMaandenDatum('2026-03-31', -1)).toBe('2026-02-28');
    expect(plusMaandenDatum('2026-09-30', -12)).toBe('2025-09-30');
    expect(plusMaandenDatum('2024-02-29', 12)).toBe('2025-02-28');
  });

  it('geeft alle dagen tussen twee datums, beide inbegrepen', () => {
    expect([...dagenTussen('2026-02-27', '2026-03-02')]).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    expect([...dagenTussen('2026-05-01', '2026-05-01')]).toEqual(['2026-05-01']);
    expect([...dagenTussen('2026-05-02', '2026-05-01')]).toEqual([]);
  });

  it('rekent dagen verschil, ook met zomer- en wintertijd', () => {
    expect(dagenVerschil('2026-03-28', '2026-03-30')).toBe(2);
    expect(dagenVerschil('2026-10-24', '2026-10-26')).toBe(2);
    expect(dagenVerschil('2026-09-30', '2026-09-01')).toBe(-29);
  });

  it('bepaalt de Amsterdamse kalenderdag, ook vlak na middernacht', () => {
    // Zomertijd (UTC+2): 22:30 UTC is al de volgende dag.
    expect(amsterdamseDatum(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
    // Wintertijd (UTC+1): 23:30 UTC is al de volgende dag, 22:30 nog niet.
    expect(amsterdamseDatum(new Date('2026-01-31T23:30:00Z'))).toBe('2026-02-01');
    expect(amsterdamseDatum(new Date('2026-01-31T22:30:00Z'))).toBe('2026-01-31');
    // Dag waarop de zomertijd ingaat.
    expect(amsterdamseDatum(new Date('2026-03-29T00:30:00Z'))).toBe('2026-03-29');
  });

  it('schrijft datums in het Nederlands', () => {
    expect(langeDatum('2026-12-25')).toBe('25 december 2026');
    expect(korteDatum('2026-09-05')).toBe('5 sep');
    expect(korteDatum('2026-03-01')).toBe('1 mrt');
  });
});
