import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aantalFilters,
  centenUitInvoer,
  filterNaarVraag,
  filterVan,
  invoerUitCenten,
  TransactieZoekSchema,
} from './transactiefilter';

describe('TransactieZoekSchema', () => {
  it('leest een volledig filter uit het adres', () => {
    const zoek = TransactieZoekSchema.parse({
      q: 'bol',
      rekening: ['a', 'b'],
      categorie: ['c1'],
      soort: ['uit', 'geen'],
      van: '2026-09-01',
      tot: '2026-09-30',
      min: 1000,
      max: 5000,
      open: 'tx-1',
    });
    expect(zoek).toEqual({
      q: 'bol',
      rekening: ['a', 'b'],
      categorie: ['c1'],
      soort: ['uit', 'geen'],
      van: '2026-09-01',
      tot: '2026-09-30',
      min: 1000,
      max: 5000,
      open: 'tx-1',
    });
  });

  it('negeert een onbruikbare waarde in plaats van het scherm te breken', () => {
    const zoek = TransactieZoekSchema.parse({
      van: 'gisteren',
      min: -5,
      max: 'veel',
      soort: ['onzin'],
      rekening: 'geen-lijst',
      q: '',
    });
    expect(zoek).toEqual({});
  });

  it('leest een getal in het adres als zoektekst', () => {
    expect(TransactieZoekSchema.parse({ q: 250 }).q).toBe('250');
  });

  it('haalt het geopende paneel uit het filter', () => {
    const zoek = TransactieZoekSchema.parse({ q: 'bol', open: 'tx-1' });
    expect(filterVan(zoek)).toEqual({ q: 'bol' });
  });
});

describe('filterNaarVraag', () => {
  it('neemt alleen ingevulde velden mee', () => {
    expect(filterNaarVraag({})).toEqual({});
    expect(filterNaarVraag({ rekening: [], soort: [] })).toEqual({});
    expect(filterNaarVraag({ q: 'bol', rekening: ['a'], min: 0, max: 100 })).toEqual({
      q: 'bol',
      rekening: ['a'],
      min: 0,
      max: 100,
    });
  });
});

describe('aantalFilters', () => {
  it('telt periode en bedrag elk als één filter', () => {
    expect(aantalFilters({})).toBe(0);
    expect(aantalFilters({ van: '2026-09-01', tot: '2026-09-30' })).toBe(1);
    expect(aantalFilters({ min: 100, max: 200 })).toBe(1);
    expect(aantalFilters({ q: 'x', rekening: ['a'], categorie: ['c'], soort: ['in'], van: '2026-01-01', min: 0 })).toBe(
      6,
    );
    expect(aantalFilters({ rekening: [] })).toBe(0);
  });
});

describe('bedrag in een invoerveld', () => {
  it('leest een bedrag met komma of punt', () => {
    expect(centenUitInvoer('12')).toBe(1200);
    expect(centenUitInvoer('12,5')).toBe(1250);
    expect(centenUitInvoer('12.05')).toBe(1205);
    expect(centenUitInvoer(' € 7,50 ')).toBe(750);
  });

  it('geeft niets terug voor leeg of iets dat geen bedrag is', () => {
    expect(centenUitInvoer('')).toBeUndefined();
    expect(centenUitInvoer('abc')).toBeUndefined();
    expect(centenUitInvoer('-5')).toBeUndefined();
    expect(centenUitInvoer('1,234')).toBeUndefined();
  });

  it('schrijft centen terug zoals iemand ze typt', () => {
    expect(invoerUitCenten(undefined)).toBe('');
    expect(invoerUitCenten(1200)).toBe('12');
    expect(invoerUitCenten(1250)).toBe('12,50');
    expect(invoerUitCenten(5)).toBe('0,05');
  });

  it('lezen en terugschrijven geven altijd hetzelfde bedrag', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999_999_999 }), (centen) => {
        expect(centenUitInvoer(invoerUitCenten(centen))).toBe(centen);
      }),
    );
  });
});
