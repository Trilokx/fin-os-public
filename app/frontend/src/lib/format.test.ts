import { describe, expect, it } from 'vitest';
import {
  asBedrag,
  bedragTekst,
  dagEnDatum,
  dagKop,
  euro,
  groteDelen,
  hoofdletter,
  korteDatum,
  langeDatum,
  maandKort,
  maandNaam,
  meervoud,
  tijdstipTekst,
} from './format';

const NB = ' ';
const MIN = '−';

describe('euro', () => {
  it('schrijft bedragen in het Nederlands, met het min-teken vóór het eurosymbool', () => {
    expect(euro(123_456)).toBe(`€${NB}1.234,56`);
    expect(euro(-123_456)).toBe(`${MIN}€${NB}1.234,56`);
    expect(euro(2_200, { plus: true })).toBe(`+€${NB}22,00`);
    expect(euro(0)).toBe(`€${NB}0,00`);
    expect(euro(100_000_000)).toBe(`€${NB}1.000.000,00`);
  });

  it('zonder centen rondt af op hele euro’s, vanaf vijftig cent omhoog', () => {
    expect(euro(49, { dec: false })).toBe(`€${NB}0`);
    expect(euro(50, { dec: false })).toBe(`€${NB}1`);
    expect(euro(199_949, { dec: false })).toBe(`€${NB}1.999`);
    expect(euro(199_950, { dec: false })).toBe(`€${NB}2.000`);
    expect(euro(-199_950, { dec: false })).toBe(`${MIN}€${NB}2.000`);
  });

  it('geeft een bedrag dat op de getoonde nauwkeurigheid nul is nooit een teken', () => {
    expect(euro(-49, { dec: false })).toBe(`€${NB}0`);
    expect(euro(49, { dec: false, plus: true })).toBe(`€${NB}0`);
    expect(euro(0, { plus: true })).toBe(`€${NB}0,00`);
    expect(euro(-1)).toBe(`${MIN}€${NB}0,01`);
  });

  it('kan het eurosymbool weglaten', () => {
    expect(euro(123_456, { sym: false })).toBe('1.234,56');
  });

  it('blijft exact bij grote bedragen: geen afrondingsfouten van kommagetallen', () => {
    expect(euro(123_456_789_012_345)).toBe(`€${NB}1.234.567.890.123,45`);
    expect(euro(1_000_000_07)).toBe(`€${NB}1.000.000,07`);
  });
});

describe('groteDelen', () => {
  it('splitst in euro’s en centen', () => {
    expect(groteDelen(-11_736_360)).toEqual({ negatief: true, euros: '117.363', cent: '60' });
    expect(groteDelen(355_460)).toEqual({ negatief: false, euros: '3.554', cent: '60' });
    expect(groteDelen(5)).toEqual({ negatief: false, euros: '0', cent: '05' });
  });

  it('nul is nooit negatief', () => {
    expect(groteDelen(0)).toEqual({ negatief: false, euros: '0', cent: '00' });
  });
});

describe('asBedrag en bedragTekst', () => {
  it('schrijft as-waarden in hele euro’s', () => {
    expect(asBedrag(123_456)).toBe('1.235');
    expect(asBedrag(-123_456)).toBe(`${MIN}1.235`);
    expect(asBedrag(-49)).toBe('0');
  });

  it('geeft voor schermlezers een gewone spatie in plaats van een niet-brekende', () => {
    expect(bedragTekst(123_456)).toBe('€ 1.234,56');
  });
});

describe('datums', () => {
  it('schrijft korte en lange datums', () => {
    expect(korteDatum('2026-09-29')).toBe('29 sep');
    expect(korteDatum('2026-03-01')).toBe('1 mrt');
    expect(langeDatum('2026-12-25')).toBe('25 december 2026');
  });

  it('kent de dag van de week', () => {
    expect(dagEnDatum('2026-09-30')).toBe('woensdag 30 september');
    expect(dagEnDatum('2024-02-29')).toBe('donderdag 29 februari');
  });

  it('schrijft maanden', () => {
    expect(maandNaam('2026-09')).toBe('september 2026');
    expect(maandKort('2026-09')).toBe('sep');
    expect(hoofdletter('september')).toBe('September');
  });

  it('zegt gisteren, vandaag of de datum bij een tijdstip, in Amsterdamse tijd', () => {
    expect(tijdstipTekst('2026-09-29T14:53:58.000Z', '2026-09-30')).toBe('gisteren 16:53');
    expect(tijdstipTekst('2026-09-30T07:33:00.000Z', '2026-09-30')).toBe('vandaag 09:33');
    expect(tijdstipTekst('2026-09-25T05:30:00.000Z', '2026-09-30')).toBe('25 sep 07:30');
    // Vlak na middernacht (Amsterdam) is het al de volgende dag, hoewel het in UTC nog gisteren is.
    expect(tijdstipTekst('2026-09-29T22:30:00.000Z', '2026-09-30')).toBe('vandaag 00:30');
  });
});

describe('meervoud', () => {
  it('kiest enkelvoud of meervoud', () => {
    expect(meervoud(1, 'dag', 'dagen')).toBe('1 dag');
    expect(meervoud(0, 'dag', 'dagen')).toBe('0 dagen');
    expect(meervoud(14, 'dag', 'dagen')).toBe('14 dagen');
  });
});

describe('dagKop', () => {
  it('noemt vandaag en gisteren bij naam', () => {
    expect(dagKop('2026-09-30', '2026-09-30')).toBe('Vandaag');
    expect(dagKop('2026-09-29', '2026-09-30')).toBe('Gisteren');
    // Ook over de jaargrens heen.
    expect(dagKop('2025-12-31', '2026-01-01')).toBe('Gisteren');
  });

  it('noemt een eerdere dag met de weekdag, en het jaar alleen als het niet dit jaar is', () => {
    expect(dagKop('2026-09-28', '2026-09-30')).toBe('Maandag 28 september');
    expect(dagKop('2025-12-31', '2026-09-30')).toBe('Woensdag 31 december 2025');
  });
});
