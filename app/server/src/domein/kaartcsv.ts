/**
 * De export van de ING-creditcard (CSV): lezen en omzetten naar boekingen
 * voor Actual. Het kenmerk (`imported_id`) is precies dat van de eerdere
 * historie-import (`actual/importeer_creditcard.mjs`), zodat overlappende
 * periodes niet dubbel binnenkomen.
 */
import type { IsoDatum } from '@finos/shared';
import type { Transaction } from './types';

export const KAART_KOPPEN = [
  'Datum',
  'Naam / Omschrijving',
  'Mutatiesoort',
  'Af Bij',
  'Bedrag (EUR)',
  'Mededelingen',
  'Kaartnummer',
] as const;

export interface KaartRegel {
  datum: IsoDatum;
  naam: string;
  /** Hele centen; negatief is geld dat eruit gaat. */
  bedrag: number;
  mededelingen: string;
  importedId: string;
}

/** Eén regel in velden; puntkomma's binnen aanhalingstekens tellen niet, de aanhalingstekens zelf vallen weg. */
function velden(regel: string): string[] {
  const uit: string[] = [];
  let huidig = '';
  let tussen = false;
  for (const teken of regel) {
    if (teken === '"') tussen = !tussen;
    else if (teken === ';' && !tussen) {
      uit.push(huidig);
      huidig = '';
    } else huidig += teken;
  }
  uit.push(huidig);
  return uit.map((v) => v.trim());
}

export function leesKaartCsv(tekst: string): { regels: KaartRegel[]; fouten: string[] } {
  const fouten: string[] = [];
  const lijnen = tekst
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((r) => r.trim());
  const koppen = velden(lijnen[0] ?? '');
  if (koppen.join(';') !== KAART_KOPPEN.join(';')) {
    return {
      regels: [],
      fouten: ['Dit is geen creditcard-export van ING: de kolommen kloppen niet.'],
    };
  }
  const regels: KaartRegel[] = [];
  for (const [i, lijn] of lijnen.slice(1).entries()) {
    const v = velden(lijn);
    const [datum = '', naam = '', soort = '', afBij = '', bedragTekst = '', mededelingen = ''] = v;
    const nr = i + 2;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) {
      fouten.push(`Regel ${nr}: geen geldige datum.`);
      continue;
    }
    if (afBij !== 'Af' && afBij !== 'Bij') {
      fouten.push(`Regel ${nr}: "Af Bij" is geen Af of Bij.`);
      continue;
    }
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(bedragTekst)) {
      fouten.push(`Regel ${nr}: het bedrag is onleesbaar.`);
      continue;
    }
    const centen = Math.round(Number(bedragTekst.replace(/\./g, '').replace(',', '.')) * 100);
    regels.push({
      datum,
      naam,
      bedrag: afBij === 'Af' ? -centen : centen,
      mededelingen: mededelingen.trim(),
      importedId: `cc-${datum}-${bedragTekst}-${afBij}-${naam.slice(0, 24)}-${soort}`,
    });
  }
  if (regels.length === 0 && fouten.length === 0) fouten.push('Het bestand bevat geen transacties.');
  return { regels, fouten };
}

/**
 * Tot welke datum de kaartexport is ingelezen: de laatste geïmporteerde
 * kaartregel (kenmerk `cc-…`). Een aflossing via de bank telt niet: die
 * zegt niets over de kaartuitgaven. `null` als er nooit een export is ingelezen.
 */
export function kaartIngelezenTot(tx: readonly Transaction[], rekeningId: string | undefined): IsoDatum | null {
  if (!rekeningId) return null;
  let tot: IsoDatum | null = null;
  for (const t of tx) {
    if (t.account === rekeningId && t.imported_id?.startsWith('cc-') && (tot === null || t.date > tot)) tot = t.date;
  }
  return tot;
}
