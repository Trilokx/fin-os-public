import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { leesIncasso, leesNotities } from '../src/domein/bankgegevens';

const INCASSO =
  'Naam: Freo Omschrijving: Incasso maandtermijn van uw lening 123456789 IBAN: NL00TEST0000000000 Kenmerk: LPT-1 Machtiging ID: CF1 Incassant ID: NL00ZZZ0000 Doorlopende incasso Valutadatum: 30-09-2026';
const PINBETALING =
  'Albert Heijn 1079 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: 29-09-2026 Tijd: 09:58 Transactie: I12345 Term: BS123 Apple Pay';

describe('leesNotities', () => {
  it('haalt de omschrijving uit een incasso en laat de rest voor het detailpaneel', () => {
    const n = leesNotities(INCASSO);
    expect(n.omschrijving).toBe('Incasso maandtermijn van uw lening 123456789');
    expect(n.banktekst).toBe(INCASSO);
    expect(n.notitie).toBeNull();
  });

  it('kort een omschrijving in tot waar het volgende onderdeel van de bank begint', () => {
    expect(
      leesNotities('Naam: STICHTING X Omschrijving: Hartelijk dank voor uw bijdrage 123-456 IBAN: NL00 Kenmerk: 99')
        .omschrijving,
    ).toBe('Hartelijk dank voor uw bijdrage 123-456');
    expect(leesNotities('Naam: X Omschrijving: Betaling naar creditcard Valutadatum: 29-09-2026').omschrijving).toBe(
      'Betaling naar creditcard',
    );
    expect(leesNotities('Naam: X Omschrijving: Alleen tekst Valutadatum: 01-01-2026').omschrijving).toBe(
      'Alleen tekst',
    );
  });

  it('noemt een pinbetaling een pinbetaling, met de betaalwijze als die bekend is', () => {
    expect(leesNotities(PINBETALING).omschrijving).toBe('Pinbetaling (Apple Pay)');
    expect(leesNotities(PINBETALING.replace('Apple Pay', 'Google Pay')).omschrijving).toBe('Pinbetaling (Google Pay)');
    expect(leesNotities(PINBETALING.replace(' Apple Pay', '')).omschrijving).toBe('Pinbetaling');
    // Het kaartnummer blijft uit de leesbare regel.
    expect(leesNotities(PINBETALING).omschrijving).not.toMatch(/4556|2703/);
  });

  it('herkent een overboeking van of naar een spaarrekening', () => {
    expect(leesNotities('Van Oranje spaarrekening D12345678 Valutadatum: 28-09-2026').omschrijving).toBe(
      'Van Oranje spaarrekening',
    );
    expect(leesNotities('Naar Oranje spaarrekening D12345678 Valutadatum: 28-09-2026').omschrijving).toBe(
      'Naar Oranje spaarrekening',
    );
  });

  it('heeft geen omschrijving als de bank alleen naam en rekening meegaf', () => {
    const n = leesNotities(
      'Naam: Hr RA Visser IBAN: NL00TEST0000000000 Datum/Tijd: 29-09-2026 12:00:00 Valutadatum: 29-09-2026',
    );
    expect(n.omschrijving).toBeNull();
    expect(n.banktekst).toContain('Hr RA Visser');
  });

  it('laat een eigen notitie een notitie, met eigen regeleinden', () => {
    expect(leesNotities('Cadeau voor mama')).toEqual({
      omschrijving: null,
      banktekst: null,
      notitie: 'Cadeau voor mama',
    });
    expect(leesNotities('  regel een\nregel twee  ').notitie).toBe('regel een\nregel twee');
  });

  it('neemt een notitie die toevallig "Term" of "Omschrijving" noemt niet voor bankdata aan', () => {
    expect(leesNotities('Long Term: sparen voor later').notitie).toBe('Long Term: sparen voor later');
    expect(leesNotities('Omschrijving: dit zette ik zelf neer').notitie).toBe('Omschrijving: dit zette ik zelf neer');
  });

  it('geeft niets terug voor lege notities', () => {
    for (const leeg of [null, undefined, '', '   ', '\n']) {
      expect(leesNotities(leeg)).toEqual({ omschrijving: null, banktekst: null, notitie: null });
    }
  });

  it('kort een erg lange omschrijving in', () => {
    const lang = leesNotities(`Naam: X Omschrijving: ${'woord '.repeat(60)} Valutadatum: 01-01-2026`).omschrijving;
    expect(lang?.length).toBeLessThanOrEqual(120);
    expect(lang?.endsWith('…')).toBe(true);
  });

  it('is altijd óf bankdata óf een notitie, nooit allebei, en verliest geen tekst', () => {
    fc.assert(
      fc.property(fc.string(), (tekst) => {
        const n = leesNotities(tekst);
        expect(n.banktekst === null || n.notitie === null).toBe(true);
        if (tekst.trim() !== '') expect(n.banktekst !== null || n.notitie !== null).toBe(true);
        if (n.omschrijving !== null) expect(n.banktekst).not.toBeNull();
      }),
    );
  });
});

describe('incasso', () => {
  it('haalt incassant en machtiging uit de tekst van de bank', () => {
    expect(
      leesIncasso(
        'Naam: Verzekeraar Omschrijving: Premie IBAN: NL00BANK0123456789 Kenmerk: 123 Machtiging ID: POL-77 Incassant ID: NL12ZZZ123456780000 Doorlopende incasso',
      ),
    ).toEqual({ incassant: 'NL12ZZZ123456780000', machtiging: 'POL-77' });
    expect(leesIncasso('Incassant ID: nl98zzz999 ')).toEqual({ incassant: 'NL98ZZZ999', machtiging: null });
    expect(leesIncasso('Albert Heijn 1079 Kaartnr: 4556')).toBeNull();
    expect(leesIncasso(null)).toBeNull();
  });
});
