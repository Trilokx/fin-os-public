/**
 * Het grootboek "zoals het vandaag is": alle transacties tot en met vandaag,
 * met de rekenregels die bepalen wat wel en niet meetelt.
 *
 * Elke transactie krijgt een soort:
 *   in      inkomstencategorie
 *   uit     uitgavencategorie
 *   intern  overboeking tussen eigen rekeningen, beginsaldo, rekening buiten
 *           budget, of groep Vermogensopbouw (sparen, pensioen, beleggen)
 *   geen    binnen budget maar nog zonder categorie
 *
 * Dit zijn dezelfde regels als de oude app-server en tools/overzicht_controle.py;
 * die laatste rekent onafhankelijk mee en vergelijkt dagelijks.
 */
import type { IsoDatum } from '@finos/shared';
import { heeftEenmalig, heeftNietMeetellen } from './eenmalig';
import { type Indeling, STANDAARD_INDELING } from './indeling';
import { koppelWederzijds } from './koppelen';
import type { Account, Category, Payee, Snapshot, Transaction } from './types';

export type Soort = 'in' | 'uit' | 'intern' | 'geen';

/**
 * Een aflossing van de creditcard waarvoor geen kaartregels zijn ingelezen: dan
 * is het afschrift het enige dat we van die kaartuitgaven weten, en telt het als
 * één uitgave in deze (alleen in de app bestaande) categorie. Zijn er wel
 * kaartregels voor die periode, dan blijft de aflossing een interne geldstroom
 * en tellen de kaartregels zelf; zo telt nooit iets dubbel.
 */
export const KAARTAFSCHRIFT = {
  id: '~kaartafschrift',
  naam: 'Creditcard (niet uitgesplitst)',
  groepId: '~kaart',
  groep: 'Creditcard',
} as const;
/** Zoveel dagen vóór een aflossing kijken we of er kaartregels zijn ingelezen. */
const AFLOSSING_PERIODE = 35;
/** Hoe de bank een creditcardaflossing omschrijft (ook in tools/overzicht_controle.py). */
/** Zoveel dagen mogen een afschrijving "PayPal Europe" en de betaling in PayPal uit elkaar liggen. */
const PAYPAL_VENSTER = 7;

export const KAART_TEKST = /betaling naar creditcard|incasso ing creditcard|creditcard more/i;

export interface PayPalKoppeling {
  /** Per afschrijving (id) de winkel uit PayPal. */
  winkel: ReadonlyMap<string, string>;
  /** Per gekoppelde afschrijving: hoeveel dagen de PayPal-betaling ervoor (−) of erna (+) lag. */
  dagen: ReadonlyMap<string, number>;
  /**
   * Afschrijvingen waar meer dan één PayPal-betaling bij past (zelfde bedrag, even dichtbij, of een
   * betaling die bij een andere afschrijving beter past): niet gekoppeld, wel genoemd.
   */
  twijfel: ReadonlyMap<string, { winkels: string[]; reden: 'even-dichtbij' | 'andere-is-beter' }>;
  /** Vanaf welke datum PayPal-gegevens er zijn; `null` zonder PayPal-rekening. */
  vanaf: IsoDatum | null;
  /** Afschrijvingen sinds `vanaf` zonder passende PayPal-betaling, en hun totaal (positief). */
  zonder: number;
  zonderTotaal: number;
  /** Afschrijvingen van vóór de PayPal-gegevens: niet te herleiden. */
  ouder: number;
}

export class Boek {
  /**
   * Alle transacties tot en met vandaag, zonder de ouderregels van
   * splitsingen: de kindregels dragen de bedragen en de categorieën.
   */
  readonly tx: readonly Transaction[];
  /** Aantal transacties met een datum na vandaag; die tellen nergens mee. */
  readonly toekomstig: number;

  private readonly accById: Map<string, Account>;
  private readonly accVanNaam: Map<string, Account>;
  private readonly catById: Map<string, Category>;
  private readonly groepNaam: Map<string, string>;
  private readonly payeeById: Map<string, Payee>;
  private readonly perRekening = new Map<string, Transaction[]>();
  private readonly soorten = new Map<string, Soort>();
  private readonly splitsingen = new Map<string, { totaal: number; delen: number }>();
  private payPal: PayPalKoppeling | undefined;
  /** Aflossingen die als kaartafschrift (uitgave) tellen; zie `KAARTAFSCHRIFT`. */
  private readonly kaartAfschriften = new Set<string>();
  private eerste: IsoDatum | null | undefined;
  /** Afgeleide aflossingen op schuldrekeningen (zie `metAflossingen`), per schuldrekening. */
  private readonly afgeleid = new Map<string, { sinds: IsoDatum; aantal: number; bedrag: number }>();

  constructor(
    readonly snapshot: Snapshot,
    readonly vandaag: IsoDatum,
    readonly indeling: Indeling = STANDAARD_INDELING,
  ) {
    const kinderen = snapshot.tx.filter((t) => !t.is_parent);
    const tot = kinderen.filter((t) => t.date <= vandaag);
    this.toekomstig = kinderen.length - tot.length;
    this.accById = new Map(snapshot.accounts.map((a) => [a.id, a]));
    this.accVanNaam = new Map(snapshot.accounts.map((a) => [a.name, a]));
    this.catById = new Map(snapshot.categories.map((c) => [c.id, c]));
    this.groepNaam = new Map(snapshot.groups.map((g) => [g.id, g.name]));
    this.payeeById = new Map(snapshot.payees.map((p) => [p.id, p]));
    this.tx = this.metAflossingen(this.metKaartAfschriften(tot));
    for (const t of this.tx) {
      const lijst = this.perRekening.get(t.account);
      if (lijst) lijst.push(t);
      else this.perRekening.set(t.account, [t]);
      if (t.parent_id) {
        const s = this.splitsingen.get(t.parent_id) ?? { totaal: 0, delen: 0 };
        s.totaal += t.amount;
        s.delen += 1;
        this.splitsingen.set(t.parent_id, s);
      }
    }
  }

  /** Markeert aflossingen zonder kaartregels in de 35 dagen ervoor, en geeft ze de categorie van het kaartafschrift. */
  private metKaartAfschriften(tx: Transaction[]): Transaction[] {
    const kaart = this.accVanNaam.get(this.indeling.kaart);
    if (!kaart) return tx;
    const dag = (d: IsoDatum) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
    const detail = tx
      .filter((t) => t.account === kaart.id && !t.starting_balance_flag && !this.isOverboeking(t))
      .map((t) => dag(t.date))
      .sort((a, b) => a - b);
    const heeftDetail = (d: number) => {
      // De eerste kaartregel op of na d - 35; is die vóór d, dan is er detail.
      let lo = 0;
      let hi = detail.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((detail[mid] ?? 0) < d - AFLOSSING_PERIODE) lo = mid + 1;
        else hi = mid;
      }
      return lo < detail.length && (detail[lo] ?? 0) < d;
    };
    for (const t of tx) {
      if (t.account === kaart.id || t.amount >= 0 || this.accById.get(t.account)?.offbudget) continue;
      const naarKaart = this.payeeById.get(t.payee ?? '')?.transfer_acct === kaart.id;
      const tekst = `${t.imported_payee ?? ''} ${t.notes ?? ''}`;
      const aflossing =
        naarKaart || KAART_TEKST.test(tekst) || this.catById.get(t.category ?? '')?.name === 'Creditcardaflossing';
      if (aflossing && !heeftDetail(dag(t.date))) this.kaartAfschriften.add(t.id);
    }
    if (this.kaartAfschriften.size === 0) return tx;
    this.catById.set(KAARTAFSCHRIFT.id, {
      id: KAARTAFSCHRIFT.id,
      name: KAARTAFSCHRIFT.naam,
      group_id: KAARTAFSCHRIFT.groepId,
      is_income: false,
      hidden: false,
    });
    this.groepNaam.set(KAARTAFSCHRIFT.groepId, KAARTAFSCHRIFT.groep);
    return tx.map((t) => (this.kaartAfschriften.has(t.id) ? { ...t, category: KAARTAFSCHRIFT.id } : t));
  }

  /**
   * Schulden bijwerken met de aflossingen van daarna: voor elke aflossing (zie
   * `Indeling.aflossingen`) na de laatste boeking op de schuldrekening komt er
   * een afgeleide boeking bij die de schuld verlaagt. Alleen in de app, niet in
   * Actual; de uitgave zelf blijft gewoon meetellen op de betaalrekening.
   */
  private metAflossingen(tx: Transaction[]): Transaction[] {
    const extra: Transaction[] = [];
    for (const a of this.indeling.aflossingen) {
      const rekening = this.accVanNaam.get(a.rekening);
      if (!rekening || rekening.closed || !rekening.offbudget) continue;
      let laatste: IsoDatum | null = null;
      for (const t of tx) if (t.account === rekening.id && (laatste === null || t.date > laatste)) laatste = t.date;
      if (laatste === null) continue;
      const stand = laatste;
      for (const t of tx) {
        if (t.date <= stand || t.amount >= 0 || t.account === rekening.id) continue;
        if (this.catById.get(t.category ?? '')?.name !== a.categorie) continue;
        if (a.tekst && !a.tekst.test(`${t.imported_payee ?? ''} ${t.notes ?? ''}`)) continue;
        extra.push({
          id: `~aflossing:${t.id}`,
          account: rekening.id,
          date: t.date,
          amount: -t.amount,
          starting_balance_flag: false,
          is_parent: false,
          imported_payee: t.imported_payee ?? null,
          notes: 'Aflossing (afgeleid van de betaalrekening)',
        });
        const som = this.afgeleid.get(rekening.id) ?? { sinds: stand, aantal: 0, bedrag: 0 };
        som.aantal += 1;
        som.bedrag += -t.amount;
        this.afgeleid.set(rekening.id, som);
      }
    }
    return extra.length === 0 ? tx : [...tx, ...extra];
  }

  /** Een afgeleide aflossing (bestaat alleen in de app). */
  isAfgeleid(t: Transaction): boolean {
    return t.id.startsWith('~aflossing:');
  }

  /** Wat de app sinds de laatste bekende stand van deze schuld zelf heeft afgetrokken; `null` als niets. */
  afgeleidVan(rekeningId: string): { sinds: IsoDatum; aantal: number; bedrag: number } | null {
    return this.afgeleid.get(rekeningId) ?? null;
  }

  /** Telt deze aflossing als kaartafschrift (uitgave)? */
  isKaartAfschrift(t: Transaction): boolean {
    return this.kaartAfschriften.has(t.id);
  }

  get rekeningen(): readonly Account[] {
    return this.snapshot.accounts;
  }

  rekening(id: string): Account | undefined {
    return this.accById.get(id);
  }

  rekeningVanNaam(naam: string): Account | undefined {
    return this.accVanNaam.get(naam);
  }

  categorie(id: string | null | undefined): Category | undefined {
    return id ? this.catById.get(id) : undefined;
  }

  /** Naam van de categoriegroep waar een categorie in zit. */
  groepVan(categorie: Category): string {
    return this.groepNaam.get(categorie.group_id) ?? '';
  }

  betaler(id: string | null | undefined): Payee | undefined {
    return id ? this.payeeById.get(id) : undefined;
  }

  /** Bij een deel van een splitsing: het totaal en het aantal delen; anders `null`. */
  splitsing(t: Transaction): { totaal: number; delen: number } | null {
    return t.parent_id ? (this.splitsingen.get(t.parent_id) ?? null) : null;
  }

  transactiesVan(rekeningId: string): readonly Transaction[] {
    return this.perRekening.get(rekeningId) ?? [];
  }

  /** Saldo in centen: de som van alle transacties op de rekening tot en met vandaag, beginsaldo inbegrepen. */
  saldo(rekeningId: string): number {
    let som = 0;
    for (const t of this.transactiesVan(rekeningId)) som += t.amount;
    return som;
  }

  /** Datum van de eerste echte boeking binnen budget (dus niet het beginsaldo); `null` zonder boekingen. */
  get eersteBoeking(): IsoDatum | null {
    if (this.eerste !== undefined) return this.eerste;
    let vroegste: IsoDatum | null = null;
    for (const t of this.tx) {
      if (t.starting_balance_flag || this.accById.get(t.account)?.offbudget) continue;
      if (vroegste === null || t.date < vroegste) vroegste = t.date;
    }
    this.eerste = vroegste;
    return vroegste;
  }

  /**
   * Betalingen via PayPal: de afschrijving op de bank heet "PayPal Europe …";
   * de PayPal-rekening (verborgen, alleen bron) kent de winkel. Een afschrijving
   * hoort bij een PayPal-betaling met precies hetzelfde bedrag binnen zeven
   * dagen, de dichtstbijzijnde eerst, en elke PayPal-betaling maar één keer.
   */
  payPalKoppeling(): PayPalKoppeling {
    if (this.payPal) return this.payPal;
    const bron = new Set(this.snapshot.accounts.filter((a) => this.indeling.verborgen.has(a.name)).map((a) => a.id));
    const betalingen = this.tx.filter((t) => bron.has(t.account) && t.amount < 0 && !t.starting_balance_flag);
    const vanaf = betalingen.reduce<IsoDatum | null>((m, t) => (m === null || t.date < m ? t.date : m), null);
    const afschrijvingen = this.tx
      .filter(
        (t) =>
          !bron.has(t.account) &&
          t.amount < 0 &&
          /paypal/i.test(t.imported_payee ?? '') &&
          !this.isOverboeking(t) &&
          !this.accById.get(t.account)?.offbudget,
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    // Alleen betalingen met een naam zijn bruikbaar; koppelen alleen als beide kanten elkaars enige beste zijn.
    const naamVan = (p: Transaction) => (this.betaler(p.payee)?.name || p.imported_payee || '').trim();
    const metNaam = betalingen.filter((p) => naamVan(p));
    const perId = new Map(metNaam.map((p) => [p.id, p]));
    const binnen = afschrijvingen.filter((t) => vanaf !== null && t.date >= vanaf);
    const ouder = afschrijvingen.length - binnen.length;
    const kant = (t: Transaction) => ({ id: t.id, datum: t.date, bedrag: t.amount });
    const uitkomst = koppelWederzijds(binnen.map(kant), metNaam.map(kant), PAYPAL_VENSTER);
    const winkel = new Map<string, string>();
    const dagen = new Map<string, number>();
    for (const [id, k] of uitkomst.paren) {
      winkel.set(id, naamVan(perId.get(k.met) as Transaction));
      dagen.set(id, k.dagen);
    }
    const twijfel = new Map<string, { winkels: string[]; reden: 'even-dichtbij' | 'andere-is-beter' }>();
    for (const [id, t] of uitkomst.twijfel) {
      twijfel.set(id, {
        winkels: [...new Set(t.kandidaten.map((k) => naamVan(perId.get(k) as Transaction)))],
        reden: t.reden,
      });
    }
    let zonder = 0;
    let zonderTotaal = 0;
    for (const t of binnen) {
      if (winkel.has(t.id)) continue;
      zonder++;
      zonderTotaal -= t.amount;
    }
    this.payPal = { winkel, dagen, twijfel, vanaf, zonder, zonderTotaal, ouder };
    return this.payPal;
  }

  /** Waarom deze afschrijving de naam van een winkel kreeg (of waarom niet), in gewone woorden; `null` als PayPal er niets mee te maken heeft. */
  payPalHerkomst(t: Transaction): string | null {
    const k = this.payPalKoppeling();
    const winkel = k.winkel.get(t.id);
    if (winkel) {
      const d = k.dagen.get(t.id) ?? 0;
      const wanneer =
        d === 0
          ? 'dezelfde dag'
          : `${Math.abs(d)} ${Math.abs(d) === 1 ? 'dag' : 'dagen'} ${d < 0 ? 'eerder' : 'later'}`;
      return `Winkelnaam uit je PayPal-rekening: daar staat een betaling aan ${winkel} met hetzelfde bedrag, ${wanneer}.`;
    }
    const twijfel = k.twijfel.get(t.id);
    if (twijfel) {
      return twijfel.reden === 'even-dichtbij'
        ? `Niet gekoppeld: in PayPal passen ${twijfel.winkels.join(' en ')} even goed (zelfde bedrag, even dichtbij).`
        : `Niet gekoppeld: de PayPal-betaling aan ${twijfel.winkels.join(' of ')} past beter bij een andere afschrijving.`;
    }
    return null;
  }

  /** De winkel achter een afschrijving via PayPal, als die te herleiden is. */
  payPalWinkel(t: Transaction): string | null {
    return this.payPalKoppeling().winkel.get(t.id) ?? null;
  }

  isOverboeking(t: Transaction): boolean {
    if (this.kaartAfschriften.has(t.id)) return false;
    if (t.transfer_id) return true;
    const payee = t.payee ? this.payeeById.get(t.payee) : undefined;
    return Boolean(payee?.transfer_acct);
  }

  /**
   * Kan deze transactie een categorie krijgen? Niet: een beginsaldo, een
   * overboeking tussen eigen rekeningen en alles op een rekening buiten budget
   * (de ouderregel van een splitsing zit niet in het boek). Een categorie erop
   * zetten zou de cijfers verstoren.
   */
  kanIndelen(t: Transaction): boolean {
    if (t.is_parent || t.starting_balance_flag || this.isOverboeking(t) || this.kaartAfschriften.has(t.id))
      return false;
    const rekening = this.accById.get(t.account);
    return rekening !== undefined && !rekening.offbudget;
  }

  /** Gemarkeerd als eenmalig (`#eenmalig` in de notitie): telt niet mee in gemiddelden. */
  eenmalig(t: Transaction): boolean {
    return heeftEenmalig(t.notes);
  }

  /** Gemarkeerd als "telt niet mee" (`#nietmeetellen`): geen inkomen of uitgave, wel saldo. */
  nietMeetellen(t: Transaction): boolean {
    return heeftNietMeetellen(t.notes);
  }

  soort(t: Transaction): Soort {
    const bekend = this.soorten.get(t.id);
    if (bekend) return bekend;
    const s = this.bepaalSoort(t);
    this.soorten.set(t.id, s);
    return s;
  }

  private bepaalSoort(t: Transaction): Soort {
    const rekening = this.accById.get(t.account);
    if (!rekening || rekening.offbudget || this.isOverboeking(t) || t.starting_balance_flag) return 'intern';
    if (heeftNietMeetellen(t.notes)) return 'intern';
    const categorie = t.category ? this.catById.get(t.category) : undefined;
    if (!categorie) return 'geen';
    if (categorie.is_income) return 'in';
    return this.indeling.vermogensGroepen.has(this.groepVan(categorie)) ? 'intern' : 'uit';
  }
}
