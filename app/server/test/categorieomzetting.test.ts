import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { pasToe, planOmzetting, type Voorstel } from '../src/domein/categorieomzetting';
import type { RuweRegel } from '../src/domein/regelmodel';
import type { Snapshot } from '../src/domein/types';
import { boeking, categorie, groep, wereld } from './hulp';

/** Een kleine administratie in de oude indeling. */
function oud(): Snapshot {
  return wereld(
    [
      boeking('hoofd', '2026-09-01', -1_000, { category: 'c-super' }),
      boeking('hoofd', '2026-09-02', -2_000, { category: 'c-bakker' }),
      boeking('hoofd', '2026-09-03', -3_000, { category: 'c-reizen' }),
      boeking('hoofd', '2026-09-04', 9_000, { category: 'c-salaris' }),
    ],
    {
      groups: [
        groep('g-ink', 'Inkomsten'),
        groep('g-nood', 'Noodzakelijke uitgaven'),
        groep('g-verm', 'Vermogensopbouw'),
      ],
      categories: [
        categorie('c-salaris', 'Salaris', 'g-ink', { is_income: true }),
        categorie('c-start', 'Starting Balances', 'g-ink', { is_income: true }),
        categorie('c-super', 'Supermarkt', 'g-nood'),
        categorie('c-bakker', 'Bakker', 'g-nood'),
        categorie('c-reizen', 'Reizen', 'g-verm'),
        categorie('c-sparen', 'Sparen', 'g-verm'),
      ],
      budget: {
        soort: 'tracking',
        maanden: [
          {
            maand: '2026-10',
            regels: [
              { categorie: 'c-super', begroot: 30_000, besteed: 0, saldo: 0 },
              { categorie: 'c-bakker', begroot: 5_000, besteed: 0, saldo: 0 },
            ],
          },
        ],
      },
    },
  );
}

const VOORSTEL: Voorstel = {
  groepen: [
    {
      naam: 'Inkomen',
      telt_als: 'inkomen',
      categorieen: [
        { naam: 'Salaris', van: ['Inkomsten/Salaris'] },
        { naam: 'Beginsaldo', van: ['Inkomsten/Starting Balances'], systeem: true },
      ],
    },
    {
      naam: 'Boodschappen & eten',
      telt_als: 'uitgave',
      categorieen: [
        { naam: 'Boodschappen', van: ['Noodzakelijke uitgaven/Supermarkt', 'Noodzakelijke uitgaven/Bakker'] },
      ],
    },
    { naam: 'Vrije tijd', telt_als: 'uitgave', categorieen: [{ naam: 'Reizen', van: ['Vermogensopbouw/Reizen'] }] },
    {
      naam: 'Sparen & vermogen',
      telt_als: 'vermogen',
      categorieen: [{ naam: 'Sparen', van: ['Vermogensopbouw/Sparen'] }],
    },
  ],
};

const regel = (id: string, categorie: string): RuweRegel => ({
  id,
  stage: null,
  conditionsOp: 'and',
  conditions: [{ field: 'imported_payee', op: 'matches', value: id }],
  actions: [{ op: 'set', field: 'category', value: categorie }],
});

describe('het omzettingsplan', () => {
  it('voegt samen in de eerste categorie, hergebruikt groepen, zet regels om en ruimt lege groepen op', () => {
    const regels = [regel('r-bakker', 'c-bakker'), regel('r-super', 'c-super')];
    const plan = planOmzetting(oud(), VOORSTEL, regels);
    expect(plan.fouten).toEqual([]);
    expect(plan.naar).toMatchObject({ 'c-bakker': 'c-super', 'c-super': 'c-super', 'c-reizen': 'c-reizen' });
    expect(plan.verwacht).toEqual({
      'c-salaris': 'Inkomen/Salaris',
      // Systeemcategorie: Actual zoekt haar op naam, dus die blijft.
      'c-start': 'Inkomen/Starting Balances',
      'c-super': 'Boodschappen & eten/Boodschappen',
      'c-reizen': 'Vrije tijd/Reizen',
      'c-sparen': 'Sparen & vermogen/Sparen',
    });
    const soorten = plan.stappen.map((s) => s.soort);
    expect(soorten.filter((s) => s === 'regel-omzetten')).toHaveLength(1);
    expect(soorten.indexOf('samenvoegen')).toBeLessThan(soorten.indexOf('categorie-zetten'));
    expect(
      plan.stappen.filter((s) => s.soort === 'groep-hernoemen').map((s) => s.soort === 'groep-hernoemen' && s.naar),
    ).toEqual(['Inkomen', 'Boodschappen & eten', 'Sparen & vermogen']);
    expect(
      plan.stappen.filter((s) => s.soort === 'groep-maken').map((s) => s.soort === 'groep-maken' && s.naam),
    ).toEqual(['Vrije tijd']);
    expect(plan.telling).toEqual({ categorieenVoor: 6, categorieenNa: 5, groepenVoor: 3, groepenNa: 4 });
  });

  it('pas toe zoals Actual: transacties en begrotingen gaan mee, regels wijzen naar de blijver', () => {
    const s = oud();
    const regels = [regel('r-bakker', 'c-bakker')];
    const plan = planOmzetting(s, VOORSTEL, regels);
    pasToe(s, regels, plan.stappen);
    expect(s.tx.map((t) => t.category)).toEqual(['c-super', 'c-super', 'c-reizen', 'c-salaris']);
    expect(s.budget?.maanden[0]?.regels).toEqual([{ categorie: 'c-super', begroot: 35_000, besteed: 0, saldo: 0 }]);
    expect(regels[0]?.actions[0]?.value).toBe('c-super');
    expect(s.groups.map((g) => g.name).sort()).toEqual([
      'Boodschappen & eten',
      'Inkomen',
      'Sparen & vermogen',
      'Vrije tijd',
    ]);
    // Reizen telt nu als uitgave, Sparen nog steeds niet.
    const boek = new Boek(s, '2026-09-30');
    expect(boek.soort(s.tx[2] as never)).toBe('uit');
    const voorBoek = new Boek(oud(), '2026-09-30');
    expect(voorBoek.soort(oud().tx[2] as never)).toBe('intern');
  });

  it('meldt wat niet past: een onbekende of dubbele verwijzing, een vergeten categorie, inkomen bij uitgaven', () => {
    const fout: Voorstel = {
      groepen: [
        {
          naam: 'Alles',
          telt_als: 'uitgave',
          categorieen: [
            { naam: 'A', van: ['Noodzakelijke uitgaven/Supermarkt', 'Inkomsten/Salaris', 'Bestaat/Niet'] },
            { naam: 'B', van: ['Noodzakelijke uitgaven/Supermarkt'] },
          ],
        },
      ],
    };
    const plan = planOmzetting(oud(), fout, []);
    expect(plan.fouten).toEqual(
      expect.arrayContaining([
        '"Bestaat/Niet" bestaat niet (meer) in Actual.',
        '"Noodzakelijke uitgaven/Supermarkt" staat twee keer in het voorstel.',
        '"Vermogensopbouw/Reizen" staat niet in het voorstel.',
        '"Alles/A" mengt inkomsten en uitgaven; dat staat Actual niet toe.',
      ]),
    );
  });
});
