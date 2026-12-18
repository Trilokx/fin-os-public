import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bankTekst, schoneNaam } from '../src/domein/winkel';

describe('schoneNaam', () => {
  it('geeft de betaler uit Actual de voorkeur boven de bankomschrijving', () => {
    expect(schoneNaam('Albert Heijn', 'ALBERT HEIJN 1234 AMSTERDAM NLD')).toBe('Albert Heijn');
    expect(schoneNaam('  Bol   .com ', null)).toBe('Bol .com');
    expect(schoneNaam('Mama', 'IBAN NL00 iets anders')).toBe('Mama');
  });

  it('schoont ook de naam van de betaler op: de bank-sync maakt betalers van wat de bank meegeeft', () => {
    expect(schoneNaam('Albert Heijn 1079', 'Albert Heijn 1079')).toBe('Albert Heijn');
    expect(schoneNaam('STICHTING DIERENLOT', null)).toBe('Stichting Dierenlot');
    expect(schoneNaam('Jumbo Rotterdam Keiz', null)).toBe('Jumbo Rotterdam Keiz');
    expect(schoneNaam('Freo', 'Freo')).toBe('Freo');
  });

  it('laat een netjes gekozen naam ongemoeid', () => {
    for (const naam of ['Bol.com', 'Netflix', 'De Jonge & Zn', 'Spotify AB', 'Huisarts Van Dijk']) {
      expect(schoneNaam(naam, null)).toBe(naam);
    }
  });

  it('maakt van een bankomschrijving in hoofdletters een leesbare naam', () => {
    expect(schoneNaam(null, 'BAKKERIJ DE GRAAF')).toBe('Bakkerij De Graaf');
    expect(schoneNaam('', 'JUMBO')).toBe('Jumbo');
  });

  it('haalt filiaalnummer, plaats en landcode weg', () => {
    expect(schoneNaam(null, 'ALBERT HEIJN 1234 AMSTERDAM NLD')).toBe('Albert Heijn');
    expect(schoneNaam(null, 'BAKKERIJ DE GRAAF 5521 UTRECHT NLD')).toBe('Bakkerij De Graaf');
    expect(schoneNaam(null, 'Lidl 732 Rotterdam ROTTERDAM NLD')).toBe('Lidl');
    expect(schoneNaam(null, 'Shell Zuidplein NLD')).toBe('Shell Zuidplein');
  });

  it('haalt een filiaalnummer voorop weg, en de afgekorte plaats vlak voor de hele plaats', () => {
    expect(schoneNaam(null, '2355 INTERTOYS ROTTERD ROTTERDAM')).toBe('Intertoys');
    expect(schoneNaam(null, '001000112803 DUBAI ARE')).toBe('Dubai');
  });

  it('haalt filiaalcodes en referenties weg, ook tussen letters en cijfers', () => {
    expect(schoneNaam(null, 'DIRK VDBROEK FIL4068 Rotterdam')).toBe('Dirk Vdbroek');
    expect(schoneNaam(null, 'bol.com A0005ER6WC Utrecht NLD')).toBe('bol.com');
    expect(schoneNaam(null, 'INCASSO CREDITCARD ACCOUNTNR 210')).toBe('Incasso Creditcard Accountnr');
  });

  it('haalt de betaaldienst voor de winkel weg', () => {
    expect(schoneNaam(null, 'PAYPAL *SPOTIFY')).toBe('Spotify');
    expect(schoneNaam(null, 'BCK*Bol.com')).toBe('Bol.com');
    expect(schoneNaam(null, 'SumUp  *Koffiebar Noord')).toBe('Koffiebar Noord');
    expect(schoneNaam(null, 'CCV*Kalok ROTTERDAM NLD')).toBe('Kalok');
    expect(schoneNaam(null, 'CCV*SKYPARTS BV ROTTERDAM NLD')).toBe('Skyparts BV');
    expect(schoneNaam(null, 'Mollie *N Char Cons... NLD')).toBe('N Char Cons...');
    expect(schoneNaam(null, 'Zettle*Loris Parfum Utrecht')).toBe('Loris Parfum');
    expect(schoneNaam(null, 'NYA*VendingWork Amsterdam NLD')).toBe('VendingWork');
    expect(schoneNaam(null, 'SEP*Aspava BV ROTTERDAM NLD')).toBe('Aspava BV');
    expect(schoneNaam(null, 'C&M*Toko Bon Apetit ROTTERDAM')).toBe('Toko Bon Apetit');
  });

  it('houdt de winkel over als het sterretje een referentiecode aankondigt', () => {
    expect(schoneNaam(null, 'UBER *TRIP8F3K2')).toBe('Uber');
    expect(schoneNaam(null, 'AMAZON*1A2B3C4D5 NLD')).toBe('Amazon');
  });

  it('houdt van een pinbetaling alleen de winkel over: alles na het filiaalnummer is locatie', () => {
    expect(schoneNaam(null, 'Praxis 2266 Rdam Feij ROTTERDAM')).toBe('Praxis');
    expect(schoneNaam(null, 'Action 1349 Capelle aan d NLD')).toBe('Action');
    expect(schoneNaam(null, 'Total Nn001997 Leiderd NLD')).toBe('Total');
    expect(schoneNaam(null, 'Lidl 614 Beggen Beggen LUX')).toBe('Lidl');
  });

  it('haalt cijfers weg die vast aan een lange naam zitten, maar niet aan een korte', () => {
    expect(schoneNaam(null, 'SUBWAY439780 CAPELLE NLD')).toBe('Subway');
    expect(schoneNaam(null, 'CCV*Wok010 ROTTERDAM NLD')).toBe('Wok010');
  });

  it('laat een sterretje staan dat bij de naam hoort, en een naam die zelf een plaats is', () => {
    expect(schoneNaam(null, 'DAGVLINDER FES* YGSYMN AMSTERDAM')).toBe('Dagvlinder Fes* Ygsymn');
    expect(schoneNaam(null, 'Rotterdam')).toBe('Rotterdam');
    expect(schoneNaam(null, 'NLD')).toBe('Nld');
  });

  it('haalt geen deel van de naam weg dat toevallig op een land of plaats lijkt', () => {
    expect(schoneNaam(null, 'ROBERT BOSCH GMBH')).toBe('Robert Bosch Gmbh');
    expect(schoneNaam(null, 'STUDIEFINANCIERING DUO')).toBe('Studiefinanciering DUO');
    expect(schoneNaam(null, 'STORTING ING')).toBe('Storting ING');
    expect(schoneNaam(null, '24 Kitchen')).toBe('24 Kitchen');
  });

  it('laat tekst met kleine letters zoals de bank hem schreef, behalve witruimte', () => {
    expect(schoneNaam(null, 'Stichting  Voorbeeld')).toBe('Stichting Voorbeeld');
    expect(schoneNaam(null, 'iDEAL Bol.com')).toBe('iDEAL Bol.com');
  });

  it('houdt afkortingen in hoofdletters', () => {
    expect(schoneNaam(null, 'NIEUWE WONING BV')).toBe('Nieuwe Woning BV');
    expect(schoneNaam(null, 'NS GROEP NV')).toBe('NS Groep NV');
  });

  it('kort erg lange namen in', () => {
    const lang = schoneNaam('x'.repeat(200), null);
    expect(lang.length).toBeLessThanOrEqual(60);
    expect(lang.endsWith('…')).toBe(true);
  });

  it('zegt eerlijk dat de tegenpartij onbekend is als er niets over is', () => {
    expect(schoneNaam(null, null)).toBe('Onbekende tegenpartij');
    expect(schoneNaam('  ', '   ')).toBe('Onbekende tegenpartij');
    expect(schoneNaam(null, 'PAYPAL *')).toBe('Onbekende tegenpartij');
  });

  it('geeft altijd een niet-lege naam van hooguit 60 tekens, en is stabiel bij herhalen', () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: null }), fc.option(fc.string(), { nil: null }), (betaler, bank) => {
        const naam = schoneNaam(betaler, bank);
        expect(naam.length).toBeGreaterThan(0);
        expect(naam.length).toBeLessThanOrEqual(60);
        expect(naam).toBe(naam.trim());
      }),
    );
    fc.assert(
      fc.property(fc.string(), (bank) => {
        const eenmaal = schoneNaam(null, bank);
        // Een tweede keer opschonen verandert niets meer (de tekst is dan al opgeschoond).
        expect(schoneNaam(eenmaal, null)).toBe(eenmaal);
      }),
    );
  });
});

describe('bankTekst', () => {
  it('toont de bankomschrijving alleen als die iets toevoegt', () => {
    expect(bankTekst('Albert Heijn', 'ALBERT HEIJN 1234 AMSTERDAM NLD')).toBe('ALBERT HEIJN 1234 AMSTERDAM NLD');
    expect(bankTekst('Albert Heijn', 'albert heijn')).toBeNull();
    expect(bankTekst('Albert Heijn', '  ')).toBeNull();
    expect(bankTekst('Albert Heijn', null)).toBeNull();
  });
});
