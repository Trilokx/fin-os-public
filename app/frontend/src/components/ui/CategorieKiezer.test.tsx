import { describe, expect, it } from 'vitest';
import { maakOpties } from '../../test/hulp';
import { groepeer } from './CategorieKiezer';

describe('categoriegroepering', () => {
  it.each([
    [100, ['g-inkomen', 'g-wonen', 'g-eten']],
    [-100, ['g-wonen', 'g-eten', 'g-inkomen']],
    [0, ['g-wonen', 'g-eten', 'g-inkomen']],
    [undefined, ['g-wonen', 'g-eten', 'g-inkomen']],
  ])('zet inkomsten naar het bedrag (%s) eerst of laatst en bewaart de overige volgorde', (bedrag, ids) => {
    const categorieen = maakOpties().categorieen;
    const origineel = structuredClone(categorieen);
    const groepen = groepeer(categorieen, bedrag);
    expect(groepen.map((g) => g.id)).toEqual(ids);
    expect(groepen.flatMap((g) => g.leden).some((c) => c.verborgen)).toBe(false);
    expect(categorieen).toEqual(origineel);
  });

  it('bewaart de volgorde binnen een groep en maakt geen groep voor uitsluitend verborgen categorieën', () => {
    const categorieen = maakOpties().categorieen;
    const eten = categorieen.find((c) => c.id === 'c-eten');
    if (!eten) throw new Error('Testcategorie ontbreekt');
    categorieen.push({ ...eten, id: 'c-bakker', naam: 'Bakker' });
    categorieen.unshift({ ...eten, id: 'c-hidden', groepId: 'g-hidden', verborgen: true });
    const groepen = groepeer(categorieen, -100);
    expect(groepen.map((g) => g.id)).toEqual(['g-wonen', 'g-eten', 'g-inkomen']);
    expect(groepen.find((g) => g.id === 'g-eten')?.leden.map((c) => c.id)).toEqual(['c-eten', 'c-bakker']);
  });
});
