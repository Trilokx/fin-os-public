/**
 * De bestanden naast Actual die de app nodig heeft: configuratie (`/config`)
 * en de controle- en synchronisatiestatus die de keten schrijft (`/audit`).
 *
 * Een ontbrekend bestand is "onbekend"; een onleesbaar bestand komt als
 * probleem terug en wordt in de app getoond, zodat een storing niet
 * onopgemerkt blijft.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IsoDatum } from '@finos/shared';
import { amsterdamseDatum } from './domein/datum';
import type { Indeling } from './domein/indeling';

export interface Omgeving {
  naam: string | null;
  nu: Date;
  /** Laatste geslaagde bank-sync. */
  laatsteSync: Date | null;
  /** Tot welke datum de creditcard bijgewerkt is (via export); `null` = onbekend. */
  creditcardTot: IsoDatum | null;
  /** Eerste datum waarop een bankkoppeling verloopt; `null` = onbekend. */
  bankVerval: IsoDatum | null;
  /** PayPal-betalingen zonder winkelnaam; `null` = bestand ontbreekt. */
  payPalZonderWinkel: { aantal: number; totaal: number } | null;
  /** Uitkomst van de dagelijkse controle; `null` = nog niet gedraaid. */
  controle: { afwijkingen: number } | null;
  /**
   * De laatste dagelijkse synchronisatie is mislukt en er is sindsdien geen
   * geslaagde geweest; `null` als alles goed ging of niets bekend is.
   */
  ketenFout: { tijdstip: Date; stappen: string[] } | null;
  /** Bezittingen die bewust niet meetellen in het nettovermogen. */
  vermogenBuiten: { naam: string; waarde: number; notitie: string }[];
  /** De bevestigde posten uit `vermogen.csv`: die horen als rekening in Actual te staan. */
  vermogenBevestigd: { naam: string; soort: 'bezit' | 'schuld'; waarde: number }[];
  /** Per bank (bron) hoeveel gekoppelde rekeningen en tot wanneer de toestemming geldt. */
  bankKoppelingen: { bron: string; rekeningen: number; geldigTot: IsoDatum | null }[];
  /** De nieuwste lokale back-up (map `_audit/backup-JJJJMMDD-UUMMSS`), lokale tijd `JJJJ-MM-DDTUU:MM`. */
  backupLokaal: string | null;
  /** De laatste geverifieerde back-up op de Mac, en of de laatste poging daarna goed ging. */
  backupMac: { tijd: string; laatsteGoed: boolean } | null;
  /** Bestanden die er wel zijn maar niet te lezen. */
  problemen: string[];
}

/** `backup-20261001-073347` wordt `2026-10-01T07:33`. */
export function backupTijd(map: string): string | null {
  const m = /^backup-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})\d{2}$/.exec(map);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : null;
}

/**
 * Het log van de back-up naar de Mac: per regel `JJJJ-MM-DDTUU:MM:SS | … | geverifieerd (…) | …`.
 * De laatste geverifieerde regel geeft het tijdstip; een regel daarna die mislukte maakt `laatsteGoed` onwaar.
 */
export function parseBackupMac(tekst: string): { tijd: string; laatsteGoed: boolean } | null {
  const regels = tekst
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(r));
  let tijd: string | null = null;
  let laatsteGoed = true;
  for (const r of regels) {
    if (/\| geverifieerd/.test(r)) {
      tijd = r.slice(0, 16);
      laatsteGoed = true;
    } else if (/mislukt|fout|error/i.test(r)) {
      laatsteGoed = false;
    }
  }
  return tijd ? { tijd, laatsteGoed } : null;
}

export interface OmgevingOpties {
  configDir: string;
  auditDir: string;
  nu: Date;
  indeling: Indeling;
  naam: string | null;
}

type Rij = Record<string, string>;

/** Puntkomma-gescheiden bestand met kopregel, zonder aanhalingstekens. */
export function parseCsv(tekst: string): Rij[] {
  const schoon = tekst.replace(/^﻿/, '').trim();
  if (!schoon) return [];
  const [kop = '', ...regels] = schoon.split(/\r?\n/);
  const koppen = kop.split(';');
  return regels
    .filter((r) => r.trim() !== '')
    .map((r) => {
      const v = r.split(';');
      return Object.fromEntries(koppen.map((k, i) => [k, v[i] ?? '']));
    });
}

/** "1.234,56" wordt 123456; leeg of onleesbaar wordt `null`. */
export function centenUitTekst(tekst: string): number | null {
  const t = tekst.trim();
  if (!t) return null;
  const getal = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(getal) ? Math.round(getal * 100) : null;
}

function leesBestand(pad: string, problemen: string[]): string | null {
  if (!fs.existsSync(pad)) return null;
  try {
    return fs.readFileSync(pad, 'utf8');
  } catch (e) {
    problemen.push(`${path.basename(pad)}: ${e instanceof Error ? e.message : 'onleesbaar'}`);
    return null;
  }
}

function leesTabel(pad: string, problemen: string[]): Rij[] | null {
  const tekst = leesBestand(pad, problemen);
  return tekst === null ? null : parseCsv(tekst);
}

/** ISO-tijdstip, ook met meer dan drie decimalen achter de seconde ("…58.4230309+02:00"). */
export function parseTijdstip(tekst: string): Date | null {
  const genormaliseerd = tekst.trim().replace(/(\.\d{3})\d+/, '$1');
  const d = new Date(genormaliseerd);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * De laatste regel van `keten-fouten.log`, bijvoorbeeld
 * `2026-09-30T09:41:41.7680551+02:00 | exitcode 1 | bank-sync=1, backup-mac=1`.
 * Oudere regels hebben geen stappen; dan blijft de lijst leeg.
 */
export function parseKetenFout(tekst: string): { tijdstip: Date; stappen: string[] } | null {
  const laatste = tekst
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean)
    .at(-1);
  if (!laatste) return null;
  const [tijd = '', , stappen = ''] = laatste.split(' | ');
  const tijdstip = parseTijdstip(tijd);
  if (!tijdstip) return null;
  return {
    tijdstip,
    stappen: stappen
      .split(',')
      .map((s) => s.trim().split('=')[0] ?? '')
      .filter(Boolean),
  };
}

export function laadOmgeving(opties: OmgevingOpties): Omgeving {
  const { configDir, auditDir, nu, indeling, naam } = opties;
  const problemen: string[] = [];
  const cfg = (n: string) => path.join(configDir, n);
  const aud = (n: string) => path.join(auditDir, n);

  const syncTekst = leesBestand(aud('laatste-sync.txt'), problemen);
  const laatsteSync = syncTekst ? parseTijdstip(syncTekst) : null;
  if (syncTekst && !laatsteSync) problemen.push('laatste-sync.txt: geen geldig tijdstip');

  const status = leesTabel(aud('bronstatus.csv'), problemen);
  const kaartRij = status?.find((r) => r.rekening === indeling.kaart);
  const creditcardTot = /^\d{4}-\d{2}-\d{2}$/.test(kaartRij?.dekking_tot ?? '')
    ? (kaartRij?.dekking_tot ?? null)
    : null;

  const punten = leesTabel(aud('aandachtspunten.csv'), problemen);
  const payPalZonderWinkel = punten
    ? {
        aantal: punten.length,
        totaal: punten.reduce((s, r) => s + Math.round(Number(r.bedrag) * 100 || 0), 0),
      }
    : null;

  const sessies = leesTabel(cfg('enablebanking-sessies.csv'), problemen);
  const verval = (sessies ?? [])
    .map((r) => r.valid_until ?? '')
    .filter(Boolean)
    .map((v) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : parseTijdstip(v) ? amsterdamseDatum(parseTijdstip(v) as Date) : '',
    )
    .filter(Boolean)
    .sort()[0];
  const bankVerval = verval ?? null;

  const controleRijen = leesTabel(aud('overzicht-controle.csv'), problemen);
  const controle =
    controleRijen && controleRijen.length > 0
      ? { afwijkingen: controleRijen[0]?.controle === 'alles' ? 0 : controleRijen.length }
      : null;

  const ketenTekst = leesBestand(aud('keten-fouten.log'), problemen);
  const laatsteKetenFout = ketenTekst ? parseKetenFout(ketenTekst) : null;
  // Alleen een fout van ná de laatste geslaagde keten telt: daarna is het weer goed gegaan.
  const ketenFout =
    laatsteKetenFout && (!laatsteSync || laatsteKetenFout.tijdstip > laatsteSync) ? laatsteKetenFout : null;

  const vermogenRijen = leesTabel(cfg('vermogen.csv'), problemen) ?? [];
  const vermogenBuiten = vermogenRijen
    .filter((r) => r.bevestigd !== 'Ja')
    .flatMap((r) => {
      const waarde = centenUitTekst(r.waarde ?? '');
      if (waarde === null) {
        problemen.push(`vermogen.csv: waarde van "${r.post ?? '?'}" is onleesbaar`);
        return [];
      }
      const bron = (r.bron ?? '').split('. ')[0]?.replace(/\.$/, '') ?? '';
      return [{ naam: r.post ?? '', waarde, notitie: `${bron}. Telt nog niet mee in je nettovermogen.` }];
    });

  const perBron = new Map<string, { rekeningen: number; geldigTot: IsoDatum | null }>();
  for (const r of sessies ?? []) {
    const v = r.valid_until ?? '';
    const tijd = /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? v
      : parseTijdstip(v)
        ? amsterdamseDatum(parseTijdstip(v) as Date)
        : null;
    const bron = r.bron || 'Bank';
    const huidig = perBron.get(bron) ?? { rekeningen: 0, geldigTot: null };
    huidig.rekeningen += 1;
    if (tijd && (huidig.geldigTot === null || tijd < huidig.geldigTot)) huidig.geldigTot = tijd;
    perBron.set(bron, huidig);
  }
  const bankKoppelingen = [...perBron].map(([bron, k]) => ({ bron, ...k }));

  let backupLokaal: string | null = null;
  try {
    backupLokaal =
      fs
        .readdirSync(auditDir)
        .map(backupTijd)
        .filter((t): t is string => t !== null)
        .sort()
        .at(-1) ?? null;
  } catch {
    backupLokaal = null;
  }
  const macTekst = leesBestand(aud('backup-mac.log'), problemen);
  const backupMac = macTekst ? parseBackupMac(macTekst) : null;

  const vermogenBevestigd = vermogenRijen
    .filter((r) => r.bevestigd === 'Ja')
    .flatMap((r) => {
      const waarde = centenUitTekst(r.waarde ?? '');
      if (waarde === null) {
        problemen.push(`vermogen.csv: waarde van "${r.post ?? '?'}" is onleesbaar`);
        return [];
      }
      return [{ naam: r.post ?? '', soort: r.soort === 'Schuld' ? ('schuld' as const) : ('bezit' as const), waarde }];
    });

  return {
    naam,
    nu,
    laatsteSync,
    creditcardTot,
    bankVerval,
    payPalZonderWinkel,
    controle,
    ketenFout,
    vermogenBuiten,
    vermogenBevestigd,
    bankKoppelingen,
    backupLokaal,
    backupMac,
    problemen,
  };
}
