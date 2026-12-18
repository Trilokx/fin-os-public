/**
 * Meldingen over de gezondheid van de gegevens: alles wat de gebruiker moet
 * weten om de cijfers te kunnen vertrouwen, of waar hij iets aan moet doen.
 * Een storing hoort hier zichtbaar te zijn, niet pas als iets niet laadt.
 */
import type { IsoDatum, Melding, MeldingNiveau } from '@finos/shared';
import type { Omgeving } from '../omgeving';
import type { BankControle } from './bankcontrole';
import { dagenVerschil, korteDatum, langeDatum } from './datum';

export interface AandachtInvoer {
  vandaag: IsoDatum;
  omgeving: Omgeving;
  /** Transacties binnen budget zonder categorie, van de laatste drie maanden. */
  zonderCategorie: number;
  /** Open rekeningen binnen budget die niet in de indeling staan. */
  nietIngedeeld: string[];
  /** Ons saldo naast het saldo dat de bank bij de laatste sync meldde. */
  bank: BankControle;
  /** Foutmelding van de laatste poging om te verversen; de getoonde gegevens zijn dan van eerder. */
  ladenFout: string | null;
}

/** Na zoveel uur zonder geslaagde bank-sync melden we dat de gegevens achterlopen. */
export const SYNC_TE_OUD_UREN = 36;
/** Vanaf zoveel dagen voor het verlopen van de bankkoppeling wordt het een aandachtspunt. */
export const VERVAL_WAARSCHUWING_DAGEN = 14;
/** De creditcard komt maandelijks via een export: pas na ruim een maand is ze achter. */
export const KAART_ACHTERSTAND_DAGEN = 35;

const VOLGORDE: Record<MeldingNiveau, number> = { fout: 0, 'let-op': 1, info: 2, goed: 3 };

/** De stappen van de dagelijkse keten (`mac/finos.sh sync`), in gewone woorden. */
export const STAPNAAM: Record<string, string> = {
  'actual-start': 'het starten van Actual',
  'bank-sync': 'de bank-sync',
  'eigen-overboekingen': 'het koppelen van overboekingen',
  spaarpotten: 'de spaarpotten',
  export: 'de export uit Actual',
  paypal: 'PayPal',
  werkboek: 'het werkboek',
  backup: 'het herstelpunt',
  retentie: 'het opruimen van oude herstelpunten',
  bronstatus: 'de bronstatus',
  'web-controle': 'de controlepagina',
  dagstaat: 'de dagstaat',
  'overzicht-controle': 'de dagelijkse controle',
  'backup-mac': 'de back-up naar de Mac',
  vervalmeldingen: 'de vervalmeldingen',
};

/** "a", "a en b", "a, b en c" */
const opsomming = (delen: readonly string[]): string =>
  delen.length <= 1 ? (delen[0] ?? '') : `${delen.slice(0, -1).join(', ')} en ${delen.at(-1)}`;

const meervoud = (n: number, een: string, meer: string) => (n === 1 ? `1 ${een}` : `${n} ${meer}`);
const heleEuros = (centen: number) =>
  new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 }).format(Math.round(centen / 100));
const metCenten = (centen: number) =>
  new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(centen) / 100);

export function bepaalAandacht(i: AandachtInvoer): Melding[] {
  const { omgeving: o, vandaag } = i;
  const lijst: Melding[] = [];
  const voeg = (m: Melding) => lijst.push(m);

  if (i.ladenFout) {
    voeg({
      sleutel: 'verversen-mislukt',
      niveau: 'fout',
      titel: 'Verversen mislukt',
      tekst: `${i.ladenFout} Je ziet de gegevens van de vorige keer.`,
      actie: null,
    });
  }

  if (o.problemen.length > 0) {
    voeg({
      sleutel: 'bestanden-onleesbaar',
      niveau: 'let-op',
      titel: `${meervoud(o.problemen.length, 'bestand is', 'bestanden zijn')} onleesbaar`,
      tekst: o.problemen.slice(0, 3).join('. '),
      actie: null,
    });
  }

  if (o.ketenFout) {
    const wat = o.ketenFout.stappen.map((s) => STAPNAAM[s] ?? s);
    voeg({
      sleutel: 'keten-mislukt',
      niveau: 'let-op',
      titel: 'De laatste dagelijkse synchronisatie is mislukt',
      tekst: `${wat.length > 0 ? `Mislukt: ${opsomming(wat)}. ` : ''}De app probeert het elk uur opnieuw; zie _audit/keten-fouten.log.`,
      actie: null,
    });
  }

  if (!o.laatsteSync) {
    voeg({
      sleutel: 'sync-onbekend',
      niveau: 'let-op',
      titel: 'Geen geslaagde bank-sync gevonden',
      tekst: 'Zonder sync zijn de gegevens mogelijk niet actueel.',
      actie: null,
    });
  } else {
    const uren = (o.nu.getTime() - o.laatsteSync.getTime()) / 3_600_000;
    if (uren > SYNC_TE_OUD_UREN) {
      voeg({
        sleutel: 'sync-achter',
        niveau: 'let-op',
        titel: 'Bank-sync loopt achter',
        tekst: `De laatste geslaagde sync is ruim ${Math.floor(uren / 24)} dagen geleden.`,
        actie: null,
      });
    }
  }

  if (o.bankVerval) {
    const dagen = dagenVerschil(vandaag, o.bankVerval);
    const tot = langeDatum(o.bankVerval);
    if (dagen < 0) {
      voeg({
        sleutel: 'bankkoppeling',
        niveau: 'fout',
        titel: 'Bankkoppeling is verlopen',
        tekst: `Sinds ${tot} komen er geen nieuwe transacties binnen. Koppel opnieuw in Actual.`,
        actie: 'instellingen',
      });
    } else if (dagen <= VERVAL_WAARSCHUWING_DAGEN) {
      voeg({
        sleutel: 'bankkoppeling',
        niveau: 'let-op',
        titel:
          dagen === 0
            ? 'Bankkoppeling verloopt vandaag'
            : `Bankkoppeling verloopt over ${meervoud(dagen, 'dag', 'dagen')}`,
        tekst: `Tot ${tot}. Koppel daarna eenmalig opnieuw in Actual.`,
        actie: 'instellingen',
      });
    } else {
      voeg({
        sleutel: 'bankkoppeling',
        niveau: 'info',
        titel: `Bankkoppeling loopt tot ${tot}`,
        tekst: 'Daarna eenmalig opnieuw koppelen in Actual. Je krijgt vanaf twee weken vooraf een melding.',
        actie: null,
      });
    }
  }

  if (o.creditcardTot && dagenVerschil(o.creditcardTot, vandaag) > KAART_ACHTERSTAND_DAGEN) {
    voeg({
      sleutel: 'creditcard-achter',
      niveau: 'let-op',
      titel: 'Creditcard loopt achter',
      tekst: `Kaartuitgaven tot ${korteDatum(o.creditcardTot)}. Importeer een nieuwe export onder Instellingen > Creditcard-export.`,
      actie: 'instellingen',
    });
  }

  if (i.zonderCategorie > 0) {
    voeg({
      sleutel: 'zonder-categorie',
      niveau: 'let-op',
      titel: `${meervoud(i.zonderCategorie, 'transactie', 'transacties')} te beoordelen`,
      tekst: 'Van de laatste drie maanden: zonder categorie of op "Te beoordelen". Deel ze in onder Nakijken.',
      actie: 'nakijken',
    });
  }

  if (o.payPalZonderWinkel && o.payPalZonderWinkel.aantal > 0) {
    voeg({
      sleutel: 'paypal-zonder-winkel',
      niveau: 'let-op',
      titel: `${meervoud(o.payPalZonderWinkel.aantal, 'PayPal-betaling', 'PayPal-betalingen')} zonder winkelnaam`,
      tekst: `Samen € ${heleEuros(o.payPalZonderWinkel.totaal)}: geen PayPal-betaling met hetzelfde bedrag gevonden. Waar dit geld heen ging is nog niet te zien.`,
      actie: null,
    });
  }

  for (const naam of i.nietIngedeeld) {
    voeg({
      sleutel: `niet-ingedeeld-${naam}`,
      niveau: 'let-op',
      titel: `Rekening "${naam}" is nog niet ingedeeld`,
      tekst: 'Ze telt wel mee in je vermogen, maar staat nog onder Overig.',
      actie: 'rekeningen',
    });
  }

  if (i.bank.wijktAf.length > 0) {
    const { wijktAf } = i.bank;
    const eerste = wijktAf[0];
    voeg({
      sleutel: 'bank-afwijking',
      niveau: 'let-op',
      titel:
        wijktAf.length === 1 && eerste
          ? `Het saldo van ${eerste.naam} wijkt af van de bank`
          : `${wijktAf.length} rekeningen wijken af van de bank`,
      tekst: `${wijktAf
        .map((w) => `${w.naam}: de bank meldt € ${metCenten(w.verschil)} ${w.verschil > 0 ? 'meer' : 'minder'}`)
        .join('. ')}. Er ontbreekt waarschijnlijk een boeking of er staat er een te veel. Vergelijk met je bankapp.`,
      actie: 'rekeningen',
    });
  } else if (i.bank.klopt.length > 0) {
    voeg({
      sleutel: 'bank-saldo',
      niveau: 'goed',
      titel: 'Saldi kloppen met de bank',
      tekst: `${opsomming(i.bank.klopt)}: wat de bank bij de laatste sync meldde is precies wat de administratie optelt.`,
      actie: null,
    });
  }

  if (o.controle === null) {
    voeg({
      sleutel: 'controle',
      niveau: 'info',
      titel: 'De dagelijkse controle heeft nog niet gedraaid',
      tekst: 'Ze vergelijkt de cijfers van de app met een onafhankelijke berekening.',
      actie: null,
    });
  } else if (o.controle.afwijkingen > 0) {
    voeg({
      sleutel: 'controle',
      niveau: 'let-op',
      titel: `De dagelijkse controle meldt ${meervoud(o.controle.afwijkingen, 'afwijking', 'afwijkingen')}`,
      tekst: 'De cijfers van de app en de onafhankelijke berekening wijken af. Zie _audit/aandacht.log.',
      actie: null,
    });
  } else {
    voeg({
      sleutel: 'controle',
      niveau: 'goed',
      titel: 'Cijfers gecontroleerd',
      tekst: 'Nettovermogen, geld op rekeningen en maandcijfers komen overeen met een onafhankelijke berekening.',
      actie: null,
    });
  }

  return lijst
    .map((m, index) => ({ m, index }))
    .sort((a, b) => VOLGORDE[a.m.niveau] - VOLGORDE[b.m.niveau] || a.index - b.index)
    .map(({ m }) => m);
}
