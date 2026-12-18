import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bouwInzicht } from '../src/domein/inzicht';
import { bouwRapport } from '../src/domein/rapport';
import { boeking, categorie, groep, VANDAAG, wereld } from './hulp';

const maanden = (van: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${van}-15T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + i);
    return d.toISOString().slice(0, 10);
  });

function opzet(begin = '2024-09') {
  const tx = [
    // Vorige periode: sep 2024 – aug 2025.
    ...maanden(begin, begin === '2024-09' ? 12 : 0).map((d) => boeking('hoofd', d, -50_000, { category: 'c-huur' })),
    ...(begin === '2024-09' ? [boeking('hoofd', '2025-03-03', -40_000, { category: 'c-eten' })] : []),
    // Deze periode: sep 2025 – aug 2026.
    ...maanden('2025-09', 13).map((d) =>
      boeking('hoofd', d, -50_000, { category: 'c-huur', imported_payee: 'Woonstad Rotterdam' }),
    ),
    ...maanden('2025-09', 12).map((d) => boeking('buffer', d, 1_200, { category: 'c-rente' })),
    ...maanden('2025-09', 12).map((d) => boeking('hoofd', d, 300_000, { category: 'c-salaris' })),
    boeking('hoofd', '2026-01-10', -120_000, { category: 'c-eten' }),
    boeking('hoofd', '2026-02-10', -70_000, { category: 'c-trading' }),
    boeking('hoofd', '2026-06-10', -30_000, { category: 'c-trading', notes: 'cursus #eenmalig' }),
    boeking('hoofd', '2026-03-10', -20_000, { category: 'c-twijfel' }),
    boeking('hoofd', '2026-04-10', -70_000, { category: 'c-freo' }),
    // Na de periode (deze maand): telt niet mee.
    boeking('hoofd', '2026-09-10', -99_000, { category: 'c-eten' }),
  ];
  const snapshot = wereld(tx);
  snapshot.groups.push(
    groep('g-trading', 'Trading'),
    groep('g-schuld', 'Schulden & aflossingen'),
    groep('g-ov', 'Overig'),
  );
  snapshot.categories.push(
    categorie('c-trading', 'Prop-firm kosten', 'g-trading'),
    categorie('c-freo', 'Freo & leningen', 'g-schuld'),
    categorie('c-twijfel', 'Te beoordelen', 'g-ov'),
    categorie('c-rente', 'Rente', 'g-inkomen', { is_income: true }),
  );
  return new Boek(snapshot, VANDAAG);
}

describe('inzicht', () => {
  it('vergelijkt de laatste twaalf volle maanden met de twaalf daarvoor, met dezelfde tellingen als Rapporten', () => {
    const boek = opzet();
    const i = bouwInzicht(boek);
    expect(i).toMatchObject({ van: '2025-09-01', tot: '2026-08-31', vorigVan: '2024-09-01', vorigTot: '2025-08-31' });
    expect(i.vorigVolledig).toBe(true);
    const rapport = bouwRapport(boek, {
      soort: 'uitgaven',
      periode: 'eigen',
      van: '2025-09-01',
      tot: '2026-08-31',
      groepeer: 'categorie',
    });
    expect(i.uitgaven.totaal).toBe(rapport.totaal);
    expect(i.uitgaven.totaal).toBe(600_000 + 120_000 + 100_000 + 20_000 + 70_000);
    expect(i.groepen.reduce((s, g) => s + g.totaal, 0)).toBe(i.uitgaven.totaal);
    expect(i.inkomen).toMatchObject({ totaal: 3_614_400, perMaand: 301_200 });
    expect(i.over.totaal).toBe(3_614_400 - 910_000);
    expect(i.aflossingen).toEqual({ totaal: 70_000, perMaand: Math.round(70_000 / 12) });
    expect(i.onbekend.totaal).toBe(20_000);
    expect(i.eenmalig).toEqual({ totaal: 30_000, aantal: 1 });
    // Vorig jaar: alleen huur en boodschappen, niets onbekends.
    expect(i.vorigOnbekend).toEqual({ perMaand: 0, aandeel: 0 });
  });

  it('geeft signalen met vaste drempels, per groep en per categorie', () => {
    const i = bouwInzicht(opzet());
    const cat = (naam: string) => i.groepen.flatMap((g) => g.categorieen).find((c) => c.naam === naam);
    expect(cat('Huur')?.signalen).toEqual(['groot']);
    expect(cat('Boodschappen')).toMatchObject({ vorig: 40_000, signalen: ['groot', 'gestegen'] });
    expect(cat('Prop-firm kosten')).toMatchObject({ vorig: 0, signalen: ['groot', 'nieuw'] });
    expect(cat('Te beoordelen')?.signalen).toEqual(['onbekend']);
    expect(i.groepen[0]).toMatchObject({ naam: 'Vast', totaal: 720_000 });
    expect(i.groepen.find((g) => g.naam === 'Trading')?.signalen).toContain('nieuw');
  });

  it('noemt een post niet nieuw of gestegen als die vorig jaar netto negatief was', () => {
    const boek = opzet();
    boek.snapshot.tx.push(boeking('hoofd', '2025-02-02', 90_000, { category: 'c-twijfel' }));
    const i = bouwInzicht(new Boek(boek.snapshot, VANDAAG));
    const twijfel = i.groepen.flatMap((g) => g.categorieen).find((c) => c.naam === 'Te beoordelen');
    expect(twijfel?.vorig).toBe(-90_000);
    expect(twijfel?.signalen).toEqual(['onbekend']);
  });

  it('zegt niets over stijgen of nieuw als er vorig jaar nog geen gegevens waren', () => {
    const i = bouwInzicht(opzet('2025-09'));
    expect(i.vorigVolledig).toBe(false);
    expect(i.uitgaven.vorig).toBeNull();
    expect(i.vorigOnbekend).toBeNull();
    const alle = i.groepen.flatMap((g) => [g, ...g.categorieen]);
    expect(alle.every((p) => p.vorig === null)).toBe(true);
    expect(alle.some((p) => p.signalen.includes('nieuw') || p.signalen.includes('gestegen'))).toBe(false);
  });

  it('zet bezit tegenover schulden, en inkomen uit bezit tegenover de vaste lasten', () => {
    const i = bouwInzicht(opzet());
    const b = i.balans;
    expect(b.netto).toBe(b.bezit - b.schuld);
    expect(b.bezitDelen.reduce((s, d) => s + d.waarde, 0)).toBe(b.bezit);
    expect(b.inkomenUitWerkPerMaand).toBe(300_000);
    expect(b.inkomenUitBezitPerMaand).toBe(1_200);
    expect(b.vasteLastenPerMaand).toBe(50_000);
    expect(b.dekking).toBeCloseTo(1_200 / 50_000);
  });
});
