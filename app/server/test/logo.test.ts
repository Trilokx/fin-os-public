import { LOGOS } from '@finos/shared';
import { describe, expect, it } from 'vitest';
import { bankVanIban, logoVan, merkIn } from '../src/domein/logo';

const basis = { bank: null, banktekst: null, categorie: null, overboeking: null };

describe('logo', () => {
  it('herkent merken in de naam en in wat de bank doorgaf', () => {
    expect(merkIn('Albert Heijn 1079 Rotterdam')).toBe('albertheijn');
    expect(merkIn('AH to go RTDA 5879')).toBe('albertheijn');
    expect(merkIn('APPLE.COM/BILL ITUNES.COM IRL')).toBe('apple');
    expect(merkIn('PAYPAL *GOOGLE YOUTUBE')).toBe('youtube');
    expect(merkIn('Kosten OranjePakket met korting')).toBe('ing');
    expect(merkIn('Barbershop Maestro')).toBeNull();
    expect(merkIn('Transaction fee')).toBeNull();
    expect(merkIn('Action 1349 Capelle')).toBe('action');
    expect(merkIn('NS Reizigers')).toBe('ns');
    expect(logoVan({ ...basis, naam: 'Odido', bank: 'ODIDO NETHERLANDS B.V.' })).toBe('odido');
    expect(logoVan({ ...basis, naam: 'Sumup Arro', bank: 'ANTHROPIC SAN FRANCISCO USA' })).toBe('anthropic');
  });

  it('geeft een overboeking tussen eigen rekeningen het logo van de bank van de andere rekening', () => {
    const over = (rekening: string | null) => ({
      ...basis,
      naam: 'Overboeking',
      overboeking: { rekening, gekoppeld: true },
    });
    expect(logoVan(over('Oranje Spaarrekening'))).toBe('ing');
    expect(logoVan(over('Buffer'))).toBe('ing');
    expect(logoVan(over('PayPal'))).toBe('paypal');
    expect(logoVan(over('Klarna'))).toBe('klarna');
    expect(logoVan(over(null))).toBe('ing');
  });

  it('geeft geld van een persoon het logo van diens bank, een bedrijf niet', () => {
    const tekst = (code: string) => `Naam: x Omschrijving: y IBAN: NL12${code}0123456789 Valutadatum: 01-10-2026`;
    expect(bankVanIban(tekst('INGB'))).toBe('ing');
    expect(bankVanIban(tekst('XXXX'))).toBeNull();
    expect(logoVan({ ...basis, naam: 'Mw S Jansen', banktekst: tekst('INGB') })).toBe('ing');
    expect(logoVan({ ...basis, naam: 'L. de Vries', banktekst: tekst('RABO') })).toBe('rabobank');
    expect(logoVan({ ...basis, naam: 'A Hassan Mohamed', banktekst: tekst('BUNQ') })).toBe('bunq');
    expect(logoVan({ ...basis, naam: 'A Hassan Mohamed', banktekst: tekst('ABNA') })).toBeNull();
    expect(logoVan({ ...basis, naam: 'Kees', categorie: 'Personen', banktekst: tekst('BUNQ') })).toBe('bunq');
    expect(logoVan({ ...basis, naam: 'Stichting Dierenlot', banktekst: tekst('INGB') })).toBeNull();
    expect(logoVan({ ...basis, naam: 'Gem Rdam Serviceorg', banktekst: tekst('INGB') })).toBeNull();
    expect(logoVan({ ...basis, naam: 'Mw S Jansen' })).toBeNull();
  });

  it('kent alleen logo’s die de app meelevert', () => {
    for (const naam of ['Jumbo', 'Netflix', 'Shell Zuidpunt', 'Kruidvat 6335', 'bol.com', 'OPENAI *CHATGPT SUBSCR']) {
      const logo = merkIn(naam);
      expect(logo === null || LOGOS.includes(logo)).toBe(true);
    }
  });
});
