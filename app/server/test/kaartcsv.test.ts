import { describe, expect, it } from 'vitest';
import { KAART_KOPPEN, kaartIngelezenTot, leesKaartCsv } from '../src/domein/kaartcsv';
import { boeking } from './hulp';

const kop = KAART_KOPPEN.map((k) => `"${k}"`).join(';');

describe('de creditcard-export van ING', () => {
  it('leest regels met aanhalingstekens en een puntkomma in de naam, en maakt hetzelfde kenmerk als de historie-import', () => {
    const tekst = `${String.fromCharCode(0xfeff)}${kop}\r\n"2026-09-17";"BOL.COM; RETOUR";"Betaling";"Af";"1.234,50";"";"2124"\r\n"2026-09-18";"AFLOSSING";"Ontvangst";"Bij";"50";"Termijn";""\r\n`;
    const { regels, fouten } = leesKaartCsv(tekst);
    expect(fouten).toEqual([]);
    expect(regels).toEqual([
      {
        datum: '2026-09-17',
        naam: 'BOL.COM; RETOUR',
        bedrag: -123_450,
        mededelingen: '',
        importedId: 'cc-2026-09-17-1.234,50-Af-BOL.COM; RETOUR-Betaling',
      },
      {
        datum: '2026-09-18',
        naam: 'AFLOSSING',
        bedrag: 5_000,
        mededelingen: 'Termijn',
        importedId: 'cc-2026-09-18-50-Bij-AFLOSSING-Ontvangst',
      },
    ]);
  });

  it('kort de naam in het kenmerk af tot 24 tekens, zoals de historie-import', () => {
    const naam = 'EEN HELE LANGE WINKELNAAM DIE DOORGAAT';
    const { regels } = leesKaartCsv(`${kop}\n2026-09-17;${naam};Betaling;Af;9,99;;2124\n`);
    expect(regels[0]?.importedId).toBe(`cc-2026-09-17-9,99-Af-${naam.slice(0, 24)}-Betaling`);
  });

  it('weigert een ander bestand en meldt onleesbare regels', () => {
    expect(leesKaartCsv('Datum;Bedrag\n2026-09-17;1\n').fouten).toEqual([
      'Dit is geen creditcard-export van ING: de kolommen kloppen niet.',
    ]);
    const { regels, fouten } = leesKaartCsv(
      `${kop}\n17-09-2026;A;Betaling;Af;1,00;;\n2026-09-17;B;Betaling;Min;1,00;;\n2026-09-17;C;Betaling;Af;veel;;\n`,
    );
    expect(regels).toEqual([]);
    expect(fouten).toEqual([
      'Regel 2: geen geldige datum.',
      'Regel 3: "Af Bij" is geen Af of Bij.',
      'Regel 4: het bedrag is onleesbaar.',
    ]);
    expect(leesKaartCsv(`${kop}\n`).fouten).toEqual(['Het bestand bevat geen transacties.']);
  });
});

describe('tot wanneer de kaart is ingelezen', () => {
  it('telt alleen geïmporteerde kaartregels, geen aflossing via de bank', () => {
    const tx = [
      boeking('kaart', '2026-09-23', -1_000, { imported_id: 'cc-2026-09-23-10,00-Af-WINKEL-Betaling' }),
      boeking('kaart', '2026-09-29', 50_000, { transfer_id: 'x' }),
      boeking('hoofd', '2026-09-30', -500, { imported_id: 'cc-elders' }),
    ];
    expect(kaartIngelezenTot(tx, 'kaart')).toBe('2026-09-23');
    expect(kaartIngelezenTot(tx.slice(1), 'kaart')).toBeNull();
    expect(kaartIngelezenTot(tx, undefined)).toBeNull();
  });
});
