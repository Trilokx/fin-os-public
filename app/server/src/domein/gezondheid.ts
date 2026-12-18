/**
 * Datagezondheid: elke controle met haar uitkomst, ook wat goed is. De
 * meldingen op het Dashboard tonen alleen wat aandacht vraagt; hier zie je
 * waarom je de cijfers kunt vertrouwen, en wat er niet bekend is.
 */
import type { Controle, Gezondheid, IsoDatum, Regels } from '@finos/shared';
import type { Omgeving } from '../omgeving';
import { KAART_ACHTERSTAND_DAGEN, STAPNAAM, SYNC_TE_OUD_UREN, VERVAL_WAARSCHUWING_DAGEN } from './aandacht';
import { bankControle } from './bankcontrole';
import type { Boek } from './boek';
import { dagenVerschil, langeDatum, maandVan, plusMaanden } from './datum';
import { metEigenTellingen } from './eigentelling';
import { bepaalVermogen } from './rekeningen';
import { nietMeegeteld } from './rekeningpagina';

export interface GezondheidInvoer {
  boek: Boek;
  omgeving: Omgeving;
  geladen: Date;
  ladenFout: string | null;
  /** Problemen met het wijzigingslog (onleesbaar, niet te schrijven). */
  logProblemen: readonly string[];
  /** Per bestand in de app-map: de melding als het onleesbaar is, anders `null`. */
  appBestanden: ReadonlyArray<{ naam: string; probleem: string | null }>;
  /** De samenvatting van de regels in Actual; `null` als ze niet te lezen waren. */
  regels: Regels['samenvatting'] | null;
}

/** Een back-up van hoogstens zoveel dagen oud is in orde (de keten maakt er elke dag één). */
const BACKUP_DAGEN = 2;

const meervoud = (n: number, een: string, meer: string) => (n === 1 ? `1 ${een}` : `${n} ${meer}`);
const opsomming = (delen: readonly string[]): string =>
  delen.length <= 1 ? (delen[0] ?? '') : `${delen.slice(0, -1).join(', ')} en ${delen.at(-1)}`;

/** `2026-10-01T07:33` als "1 oktober om 07:33". */
const lokaleTijd = (t: string) => `${langeDatum(t.slice(0, 10) as IsoDatum)} om ${t.slice(11, 16)}`;
const klok = (d: Date) =>
  new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);

export function bepaalGezondheid(i: GezondheidInvoer): Gezondheid {
  const { boek } = i;
  const o = metEigenTellingen(boek, i.omgeving);
  const vandaag = boek.vandaag;
  const controles: Controle[] = [];
  const voeg = (c: Controle) => controles.push(c);

  // ── Gegevens ─────────────────────────────────────────────────────────────
  voeg(
    i.ladenFout
      ? {
          sleutel: 'laden',
          groep: 'gegevens',
          titel: 'Lezen uit Actual',
          status: 'fout',
          tekst: `${i.ladenFout} Je ziet de gegevens van ${klok(i.geladen)}.`,
        }
      : {
          sleutel: 'laden',
          groep: 'gegevens',
          titel: 'Lezen uit Actual',
          status: 'goed',
          tekst: `Gelezen op ${klok(i.geladen)}: ${meervoud(boek.tx.length, 'transactie', 'transacties')}.`,
        },
  );

  if (!o.laatsteSync) {
    voeg({
      sleutel: 'sync',
      groep: 'gegevens',
      titel: 'Bank-sync',
      status: 'let-op',
      tekst: 'Geen geslaagde sync gevonden.',
    });
  } else {
    const uren = (o.nu.getTime() - o.laatsteSync.getTime()) / 3_600_000;
    voeg({
      sleutel: 'sync',
      groep: 'gegevens',
      titel: 'Bank-sync',
      status: uren > SYNC_TE_OUD_UREN ? 'let-op' : 'goed',
      tekst: `Laatste geslaagde sync op ${klok(o.laatsteSync)}.${uren > SYNC_TE_OUD_UREN ? ' Dat is langer dan anderhalve dag geleden.' : ''}`,
    });
  }

  voeg(
    o.ketenFout
      ? {
          sleutel: 'keten',
          groep: 'gegevens',
          titel: 'Dagelijkse keten',
          status: 'let-op',
          tekst: `Mislukt op ${klok(o.ketenFout.tijdstip)}${
            o.ketenFout.stappen.length > 0 ? `: ${opsomming(o.ketenFout.stappen.map((s) => STAPNAAM[s] ?? s))}` : ''
          }. De watchdog probeert het elk uur opnieuw.`,
        }
      : {
          sleutel: 'keten',
          groep: 'gegevens',
          titel: 'Dagelijkse keten',
          status: o.laatsteSync ? 'goed' : 'onbekend',
          tekst: o.laatsteSync ? 'Sinds de laatste geslaagde sync geen mislukte stappen.' : 'Nog geen keten gezien.',
        },
  );

  voeg(
    o.controle === null
      ? {
          sleutel: 'controle',
          groep: 'gegevens',
          titel: 'Onafhankelijke controle',
          status: 'onbekend',
          tekst: 'De dagelijkse controle (overzicht_controle.py) heeft nog geen uitslag.',
        }
      : {
          sleutel: 'controle',
          groep: 'gegevens',
          titel: 'Onafhankelijke controle',
          status: o.controle.afwijkingen === 0 ? 'goed' : 'let-op',
          tekst:
            o.controle.afwijkingen === 0
              ? 'Een los script rekent elke dag dezelfde totalen na: alles gelijk.'
              : `${meervoud(o.controle.afwijkingen, 'afwijking', 'afwijkingen')} tussen de app en de controle; zie _audit/overzicht-controle.csv.`,
        },
  );

  const bank = bankControle(boek);
  const gecontroleerd = bank.klopt.length + bank.wijktAf.length;
  voeg({
    sleutel: 'bank-saldo',
    groep: 'gegevens',
    titel: 'Saldo klopt met de bank',
    status: gecontroleerd === 0 ? 'onbekend' : bank.wijktAf.length > 0 ? 'let-op' : 'goed',
    tekst:
      gecontroleerd === 0
        ? 'Geen rekening met een banksaldo om mee te vergelijken.'
        : bank.wijktAf.length > 0
          ? `Wijkt af: ${opsomming(bank.wijktAf.map((w) => w.naam))}.`
          : `${opsomming(bank.klopt)}: op de cent gelijk aan het saldo dat de bank meldde.`,
  });

  voeg(
    o.creditcardTot === null
      ? {
          sleutel: 'creditcard',
          groep: 'gegevens',
          titel: 'Creditcard',
          status: 'onbekend',
          tekst: 'Er is nog geen creditcard-export ingelezen.',
        }
      : {
          sleutel: 'creditcard',
          groep: 'gegevens',
          titel: 'Creditcard',
          status: dagenVerschil(o.creditcardTot, vandaag) > KAART_ACHTERSTAND_DAGEN ? 'let-op' : 'goed',
          tekst: `Kaartuitgaven ingelezen tot ${langeDatum(o.creditcardTot)}${
            dagenVerschil(o.creditcardTot, vandaag) > KAART_ACHTERSTAND_DAGEN
              ? '. Importeer een nieuwe export onder Creditcard-export.'
              : '.'
          }`,
        },
  );

  const sinds = `${plusMaanden(maandVan(vandaag), -2)}-01`;
  const zonder = boek.tx.filter((t) => boek.soort(t) === 'geen' && t.date >= sinds).length;
  voeg({
    sleutel: 'zonder-categorie',
    groep: 'gegevens',
    titel: 'Ingedeeld',
    status: zonder === 0 ? 'goed' : 'let-op',
    tekst:
      zonder === 0
        ? 'Alle transacties van de laatste drie maanden hebben een categorie.'
        : `${meervoud(zonder, 'transactie', 'transacties')} van de laatste drie maanden zonder categorie.`,
  });

  const pp = boek.payPalKoppeling();
  if (pp.vanaf) {
    const totaal = pp.winkel.size + pp.zonder;
    voeg({
      sleutel: 'paypal',
      groep: 'gegevens',
      titel: 'PayPal-winkelnamen',
      status: pp.zonder === 0 ? 'goed' : 'let-op',
      tekst: [
        `${pp.winkel.size} van ${meervoud(totaal, 'betaling', 'betalingen')} via PayPal sinds ${langeDatum(pp.vanaf)} herleid tot de winkel.`,
        pp.ouder > 0
          ? `${meervoud(pp.ouder, 'betaling', 'betalingen')} van daarvoor ${pp.ouder === 1 ? 'is' : 'zijn'} niet te herleiden: PayPal levert via de bank maar 90 dagen terug.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    });
  } else if (o.payPalZonderWinkel !== null) {
    voeg({
      sleutel: 'paypal',
      groep: 'gegevens',
      titel: 'PayPal-winkelnamen',
      status: o.payPalZonderWinkel.aantal === 0 ? 'goed' : 'let-op',
      tekst:
        o.payPalZonderWinkel.aantal === 0
          ? 'Elke PayPal-betaling heeft een winkelnaam.'
          : `${meervoud(o.payPalZonderWinkel.aantal, 'PayPal-betaling', 'PayPal-betalingen')} zonder winkelnaam.`,
    });
  }

  const vermogen = bepaalVermogen(boek);
  const ontbreekt = nietMeegeteld(boek, o).filter((x) => x.letOp);
  voeg({
    sleutel: 'vermogen',
    groep: 'gegevens',
    titel: 'Nettovermogen compleet',
    status: vermogen.nietIngedeeld.length > 0 || ontbreekt.length > 0 ? 'let-op' : 'goed',
    tekst:
      vermogen.nietIngedeeld.length > 0 || ontbreekt.length > 0
        ? [
            vermogen.nietIngedeeld.length > 0 ? `Niet ingedeeld: ${opsomming(vermogen.nietIngedeeld)}.` : '',
            ontbreekt.length > 0 ? `Ontbreekt mogelijk: ${opsomming(ontbreekt.map((x) => x.naam))}.` : '',
          ]
            .filter(Boolean)
            .join(' ')
        : 'Elke rekening is ingedeeld en niets uit je vermogenslijst ontbreekt.',
  });

  const r = i.regels;
  voeg(
    r === null
      ? {
          sleutel: 'regels',
          groep: 'gegevens',
          titel: 'Regels',
          status: 'onbekend',
          tekst: 'De regels in Actual konden niet worden gelezen.',
        }
      : {
          sleutel: 'regels',
          groep: 'gegevens',
          titel: 'Regels',
          status: r.ongeldig > 0 ? 'let-op' : 'goed',
          tekst: [
            `${meervoud(r.totaal, 'regel', 'regels')} in Actual.`,
            r.ongeldig > 0
              ? `${meervoud(r.ongeldig, 'heeft', 'hebben')} een ongeldig patroon en raakt nooit iets.`
              : '',
            r.nietRecent > 0
              ? `${meervoud(r.nietRecent, 'raakte', 'raakten')} het afgelopen jaar niets; zie Instellingen > Regels.`
              : '',
          ]
            .filter(Boolean)
            .join(' '),
        },
  );

  // ── Bankkoppelingen ──────────────────────────────────────────────────────
  if (o.bankKoppelingen.length === 0) {
    voeg({
      sleutel: 'koppeling',
      groep: 'bank',
      titel: 'Bankkoppelingen',
      status: 'onbekend',
      tekst: 'Geen gegevens over de bankkoppelingen (config/enablebanking-sessies.csv).',
    });
  }
  for (const k of o.bankKoppelingen) {
    const dagen = k.geldigTot === null ? null : dagenVerschil(vandaag, k.geldigTot);
    voeg({
      sleutel: `koppeling-${k.bron.toLowerCase()}`,
      groep: 'bank',
      titel: `${k.bron} (${meervoud(k.rekeningen, 'rekening', 'rekeningen')})`,
      status: dagen === null ? 'onbekend' : dagen < 0 ? 'fout' : dagen <= VERVAL_WAARSCHUWING_DAGEN ? 'let-op' : 'goed',
      tekst:
        k.geldigTot === null || dagen === null
          ? 'Niet bekend tot wanneer de toestemming geldt.'
          : dagen < 0
            ? `Verlopen sinds ${langeDatum(k.geldigTot)}: er komen geen nieuwe transacties binnen.`
            : `Toestemming tot ${langeDatum(k.geldigTot)} (nog ${meervoud(dagen, 'dag', 'dagen')}).`,
    });
  }

  // ── App ──────────────────────────────────────────────────────────────────
  voeg({
    sleutel: 'wijzigingslog',
    groep: 'app',
    titel: 'Wijzigingslog',
    status: i.logProblemen.length > 0 ? 'fout' : 'goed',
    tekst:
      i.logProblemen.length > 0
        ? `${i.logProblemen.join('. ')}. Nieuwe wijzigingen zijn geblokkeerd tot het log hersteld is.`
        : 'Leesbaar en te schrijven: elke wijziging is terug te draaien.',
  });
  const kapot = i.appBestanden.filter((b) => b.probleem);
  voeg({
    sleutel: 'app-bestanden',
    groep: 'app',
    titel: 'Eigen gegevens van de app',
    status: kapot.length > 0 ? 'fout' : 'goed',
    tekst:
      kapot.length > 0
        ? kapot.map((b) => b.probleem).join(' ')
        : `${opsomming(i.appBestanden.map((b) => b.naam))}: leesbaar.`,
  });
  voeg({
    sleutel: 'config',
    groep: 'app',
    titel: 'Configuratie en statusbestanden',
    status: o.problemen.length > 0 ? 'let-op' : 'goed',
    tekst: o.problemen.length > 0 ? `${o.problemen.join('. ')}.` : 'Alle bestanden die er zijn, zijn leesbaar.',
  });

  // ── Back-up ──────────────────────────────────────────────────────────────
  const backupOud = (t: string) => dagenVerschil(t.slice(0, 10) as IsoDatum, vandaag) > BACKUP_DAGEN;
  voeg(
    o.backupLokaal === null
      ? {
          sleutel: 'backup-lokaal',
          groep: 'backup',
          titel: 'Back-up op deze pc',
          status: 'onbekend',
          tekst: 'Geen back-up gevonden in _audit.',
        }
      : {
          sleutel: 'backup-lokaal',
          groep: 'backup',
          titel: 'Back-up op deze pc',
          status: backupOud(o.backupLokaal) ? 'let-op' : 'goed',
          tekst: `Nieuwste van ${lokaleTijd(o.backupLokaal)}.`,
        },
  );
  voeg(
    o.backupMac === null
      ? {
          sleutel: 'backup-mac',
          groep: 'backup',
          titel: 'Back-up op de Mac',
          status: 'onbekend',
          tekst: 'Nog geen geverifieerde back-up op de Mac gevonden.',
        }
      : {
          sleutel: 'backup-mac',
          groep: 'backup',
          titel: 'Back-up op de Mac',
          status: !o.backupMac.laatsteGoed || backupOud(o.backupMac.tijd) ? 'let-op' : 'goed',
          tekst: `Versleuteld en na het overzetten teruggelezen op ${lokaleTijd(o.backupMac.tijd)}.${
            o.backupMac.laatsteGoed ? '' : ' Een latere poging is mislukt; zie _audit/backup-mac.log.'
          }`,
        },
  );

  const tel = (s: Controle['status']) => controles.filter((c) => c.status === s).length;
  return {
    vandaag,
    controles,
    samenvatting: { goed: tel('goed'), letOp: tel('let-op'), fout: tel('fout'), onbekend: tel('onbekend') },
  };
}
