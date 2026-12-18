import { describe, expect, it } from 'vitest';
import { herkenPeriode, periodeKeuzes } from './perioden';

const keuze = (vandaag: string, sleutel: string) => periodeKeuzes(vandaag).find((k) => k.sleutel === sleutel);

describe('periodeKeuzes', () => {
  it('kent deze maand, vorige maand, drie maanden, dit jaar en alles', () => {
    expect(periodeKeuzes('2026-09-30').map((k) => k.label)).toEqual([
      'Deze maand',
      'Vorige maand',
      'Laatste 3 maanden',
      'Dit jaar',
      'Alles',
    ]);
  });

  it('rekent vanaf de eerste van de maand tot en met vandaag', () => {
    expect(keuze('2026-09-15', 'deze-maand')).toMatchObject({ van: '2026-09-01', tot: '2026-09-15' });
    expect(keuze('2026-09-15', 'dit-jaar')).toMatchObject({ van: '2026-01-01', tot: '2026-09-15' });
  });

  it('neemt als vorige maand de hele maand ervoor, ook over de jaargrens', () => {
    expect(keuze('2026-09-15', 'vorige-maand')).toMatchObject({ van: '2026-08-01', tot: '2026-08-31' });
    expect(keuze('2026-01-15', 'vorige-maand')).toMatchObject({ van: '2025-12-01', tot: '2025-12-31' });
  });

  it('kent de schrikkeldag', () => {
    expect(keuze('2028-03-05', 'vorige-maand')).toMatchObject({ van: '2028-02-01', tot: '2028-02-29' });
    expect(keuze('2027-03-05', 'vorige-maand')).toMatchObject({ van: '2027-02-01', tot: '2027-02-28' });
  });

  it('begint de laatste drie maanden op de eerste van twee maanden terug, ook over de jaargrens', () => {
    expect(keuze('2026-09-30', 'drie-maanden')).toMatchObject({ van: '2026-07-01', tot: '2026-09-30' });
    expect(keuze('2026-01-15', 'drie-maanden')).toMatchObject({ van: '2025-11-01', tot: '2026-01-15' });
  });

  it('heeft voor alles geen grenzen', () => {
    expect(keuze('2026-09-30', 'alles')).toMatchObject({ van: undefined, tot: undefined });
  });
});

describe('herkenPeriode', () => {
  it('herkent een keuze aan haar datums, en anders is de periode eigen', () => {
    expect(herkenPeriode('2026-09-30', '2026-09-01', '2026-09-30')?.sleutel).toBe('deze-maand');
    expect(herkenPeriode('2026-09-30', undefined, undefined)?.sleutel).toBe('alles');
    expect(herkenPeriode('2026-09-30', '2026-09-03', '2026-09-30')).toBeUndefined();
  });
});
