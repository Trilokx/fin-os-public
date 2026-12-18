/**
 * De notities van een transactie in Actual zijn twee dingen door elkaar: een
 * eigen notitie van jou, of (bij transacties die de bank-sync binnenhaalt) de
 * complete omschrijving van de bank, zoals
 *
 *   Naam: Freo Omschrijving: Incasso maandtermijn van uw lening 1234 IBAN: NL.. Kenmerk: ..
 *   Albert Heijn 1079 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: .. Tijd: .. Term: .. Apple Pay
 *
 * In een lijst wil je daar één leesbare regel van ("Incasso maandtermijn van
 * uw lening", "Pinbetaling"), en de rest alleen op verzoek. Dit scheidt ze.
 */
import { zonderEenmalig } from './eenmalig';

export interface Notities {
  /** Eén korte, leesbare regel uit de tekst van de bank; `null` als daar niets bruikbaars in staat. */
  omschrijving: string | null;
  /** De complete tekst van de bank, voor wie het precies wil weten. */
  banktekst: string | null;
  /** Wat je zelf als notitie zette. */
  notitie: string | null;
}

/** Kenmerken van de tekst die de bank meegeeft; een eigen notitie bevat dit niet. */
const BANKMARKERING = /(?:Valutadatum:|Kaartnr:|IBAN:|Datum\/Tijd:|Machtiging ID:|Incassant ID:)/;
const VAN_NAAR_REKENING = /^(?:Van|Naar) .+? (?:spaar)?rekening\b/i;

/** Het einde van een omschrijving: het volgende onderdeel dat de bank erachter zet. */
const EINDE_OMSCHRIJVING =
  /\s+(?:IBAN:|Kenmerk:|Machtiging ID:|Incassant ID:|Valutadatum:|Datum\/Tijd:|Doorlopende incasso|Kaartnr:)/;

const MAX_LENGTE = 120;

const inelkaar = (tekst: string): string => tekst.replace(/\s+/g, ' ').trim();

function inkorten(tekst: string): string {
  return tekst.length <= MAX_LENGTE ? tekst : `${tekst.slice(0, MAX_LENGTE - 1).trimEnd()}…`;
}

function omschrijvingUit(tekst: string): string | null {
  const m = /Omschrijving:\s*(.*)$/s.exec(tekst);
  if (m?.[1]) {
    const rest = m[1];
    const einde = EINDE_OMSCHRIJVING.exec(rest);
    const zin = inelkaar(einde ? rest.slice(0, einde.index) : rest);
    if (zin) return inkorten(zin);
  }
  if (/Kaartnr:/.test(tekst)) {
    const betaalwijze = /Apple Pay/i.test(tekst) ? ' (Apple Pay)' : /Google Pay/i.test(tekst) ? ' (Google Pay)' : '';
    return `Pinbetaling${betaalwijze}`;
  }
  const rekening = VAN_NAAR_REKENING.exec(tekst);
  if (rekening) return inelkaar(rekening[0]);
  return null;
}

export function leesNotities(ruw: string | null | undefined): Notities {
  // Het label #eenmalig is een markering, geen tekst: de app toont het apart.
  const notes = zonderEenmalig(ruw);
  const tekst = inelkaar(notes ?? '');
  if (!tekst) return { omschrijving: null, banktekst: null, notitie: null };
  const vanBank = BANKMARKERING.test(tekst) || VAN_NAAR_REKENING.test(tekst);
  if (!vanBank) return { omschrijving: null, banktekst: null, notitie: notes?.trim() ?? null };
  return { omschrijving: omschrijvingUit(tekst), banktekst: tekst, notitie: null };
}

/** Kenmerken van een incasso in de tekst van de bank: wie incasseert, en onder welke machtiging. */
export interface Incasso {
  incassant: string;
  machtiging: string | null;
}

/**
 * Incassant-ID en Machtiging-ID uit de tekst van de bank. Samen herkennen ze
 * een vaste last betrouwbaarder dan een naam: dezelfde verzekeraar met twee
 * polissen heeft twee machtigingen.
 */
export function leesIncasso(notes: string | null | undefined): Incasso | null {
  const tekst = notes ?? '';
  const incassant = /Incassant ID:\s*([A-Z0-9][A-Z0-9-]{4,})/i.exec(tekst)?.[1];
  if (!incassant) return null;
  const machtiging = /Machtiging ID:\s*(\S+)/i.exec(tekst)?.[1] ?? null;
  return { incassant: incassant.toUpperCase(), machtiging };
}
