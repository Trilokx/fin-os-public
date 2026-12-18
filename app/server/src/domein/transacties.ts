/**
 * De transacties als lijst: elke boeking als rij met een leesbare naam, de
 * categorie, wat hij voor de cijfers betekent, en zoeken, filteren en
 * bladeren.
 *
 * De rijen zijn dezelfde transacties als waar de cijfers op rekenen
 * (`boek.tx`: tot en met vandaag, zonder de ouderregel van een splitsing),
 * zodat wat je ziet optelt tot wat op het Dashboard staat.
 */
import type { Transactie, TransactieLijst, TransactieVraag } from '@finos/shared';
import { TransactieVraagSchema } from '@finos/shared';
import { leesNotities } from './bankgegevens';
import type { Boek } from './boek';
import { logoVan } from './logo';
import type { Transaction } from './types';
import { bankTekst, schoneNaam, zoekSleutel } from './winkel';

/** Zonder accenten en hoofdletters, zodat "cafe" ook "Café" vindt. */
export const normaliseer = (tekst: string): string => tekst.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "12,50" of "12.50" of "12" als centen; `null` als het geen bedrag is. */
export function bedragUitTekst(token: string): number | null {
  const m = /^[+\-−]?(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(token);
  if (!m) return null;
  const euros = Number(m[1]);
  const cent = Number((m[2] ?? '').padEnd(2, '0'));
  return euros * 100 + cent;
}

/** Eén rij zoals de lijst hem toont. */
export function maakRij(boek: Boek, t: Transaction): Transactie {
  const rekening = boek.rekening(t.account);
  const betaler = boek.betaler(t.payee);
  const categorie = boek.categorie(t.category);

  const notities = leesNotities(t.notes);
  const sleutel = zoekSleutel(t.imported_payee);
  let overboeking: Transactie['overboeking'] = null;
  let naam: string;
  if (t.starting_balance_flag) {
    naam = 'Beginsaldo';
  } else if (boek.isOverboeking(t)) {
    const tegen = betaler?.transfer_acct ? boek.rekening(betaler.transfer_acct) : undefined;
    const tegenNaam = tegen?.name ?? (betaler?.name || null);
    overboeking = { rekening: tegenNaam, gekoppeld: Boolean(t.transfer_id) };
    const richting = t.amount < 0 ? 'naar' : 'van';
    naam = tegenNaam ? `Overboeking ${richting} ${tegenNaam}` : 'Overboeking';
  } else {
    // Via PayPal: de winkel uit de PayPal-rekening in plaats van "PayPal Europe".
    const viaPayPal = boek.payPalWinkel(t);
    naam = viaPayPal ? schoneNaam(viaPayPal, null) : schoneNaam(betaler?.name, t.imported_payee);
    // Geen betaler en geen bankomschrijving: dan is een notitie het enige dat zegt waar het over gaat.
    const eersteRegel = notities.notitie?.split(/\r?\n/)[0]?.trim();
    if (!betaler?.name && !t.imported_payee?.trim() && eersteRegel) naam = schoneNaam(eersteRegel, null);
  }

  return {
    id: t.id,
    datum: t.date,
    rekeningId: t.account,
    rekening: rekening?.name ?? '',
    bedrag: t.amount,
    naam,
    // Bij een overboeking zegt de naam al van wie naar wie; de naam van de tegenpartij erbij is ruis.
    bank: overboeking ? null : bankTekst(naam, t.imported_payee),
    omschrijving: notities.omschrijving,
    banktekst: notities.banktekst,
    notitie: notities.notitie,
    categorieId: categorie?.id ?? null,
    categorie: categorie?.name ?? null,
    groep: categorie ? boek.groepVan(categorie) : null,
    soort: boek.soort(t),
    overboeking,
    splitsing: boek.splitsing(t),
    indeelbaar: boek.kanIndelen(t),
    eenmalig: boek.eenmalig(t),
    sleutel: sleutel.length >= 2 ? sleutel : null,
    herkomst: boek.payPalHerkomst(t),
    nietMeetellen: boek.nietMeetellen(t),
    logo: logoVan({
      naam,
      bank: t.imported_payee ?? null,
      banktekst: notities.banktekst,
      categorie: categorie?.name ?? null,
      overboeking,
    }),
  };
}

interface Regel {
  rij: Transactie;
  /**
   * Hoort alleen bij de lijst van zijn eigen rekening: een beginsaldo, of een
   * boeking op een rekening die de app nooit toont (zoals PayPal). In de lijst
   * met alle transacties staat dit niet, want het is geen gebeurtenis.
   */
  alleenBijRekening: boolean;
  /** Om te zoeken: alles wat de gebruiker ziet, zonder accenten en hoofdletters. */
  zoek: string;
  volgorde: number;
}

type Sleutel = readonly [datum: string, volgorde: number, id: string];

/** Nieuwste eerst; binnen een dag de laatst geboekte eerst, zoals Actual het toont. */
const vergelijk = (a: Sleutel, b: Sleutel): number =>
  a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[1] - a[1] || (a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : 0);

const sleutelVan = (r: Regel): Sleutel => [r.rij.datum, r.volgorde, r.rij.id];

export class OngeldigeCursor extends Error {}

function leesCursor(tekst: string): Sleutel {
  try {
    const waarde: unknown = JSON.parse(Buffer.from(tekst, 'base64url').toString('utf8'));
    if (
      Array.isArray(waarde) &&
      waarde.length === 3 &&
      typeof waarde[0] === 'string' &&
      typeof waarde[1] === 'number' &&
      typeof waarde[2] === 'string'
    ) {
      return [waarde[0], waarde[1], waarde[2]];
    }
  } catch {
    // valt door naar de fout hieronder
  }
  throw new OngeldigeCursor('Ongeldige cursor');
}

const schrijfCursor = (s: Sleutel): string => Buffer.from(JSON.stringify(s), 'utf8').toString('base64url');

/** Alle rijen van een boek, één keer gemaakt en gesorteerd; zoeken is daarna een filter. */
export class TransactieIndex {
  private readonly regels: readonly Regel[];

  constructor(private readonly boek: Boek) {
    // Afgeleide aflossingen bestaan niet in Actual: geen rij om te tonen of te wijzigen.
    this.regels = boek.tx
      .filter((t) => !boek.isAfgeleid(t))
      .map((t): Regel => {
        const rij = maakRij(boek, t);
        const zoek = normaliseer(
          [rij.naam, rij.bank, rij.omschrijving, rij.notitie, rij.categorie, rij.groep, rij.rekening]
            .filter(Boolean)
            .join(' '),
        );
        const verborgen = boek.indeling.verborgen.has(rij.rekening);
        return {
          rij,
          zoek,
          volgorde: t.sort_order ?? 0,
          alleenBijRekening: verborgen || Boolean(t.starting_balance_flag),
        };
      })
      .sort((a, b) => vergelijk(sleutelVan(a), sleutelVan(b)));
  }

  get totaal(): number {
    return this.regels.length;
  }

  rij(id: string): Transactie | undefined {
    return this.regels.find((r) => r.rij.id === id)?.rij;
  }

  zoek(vraag: TransactieVraag): TransactieLijst {
    const v = TransactieVraagSchema.parse(vraag);
    const rekeningen = v.rekening ? new Set(v.rekening) : null;
    const categorieen = v.categorie ? new Set(v.categorie) : null;
    const groepen = v.groep ? new Set(v.groep.map(normaliseer)) : null;
    const soorten = v.soort ? new Set(v.soort) : null;
    const tokens = v.q ? normaliseer(v.q).split(/\s+/).filter(Boolean) : [];
    const bedragen = tokens.map(bedragUitTekst);

    const voldoet = ({ rij, zoek, alleenBijRekening }: Regel): boolean => {
      if (rekeningen ? !rekeningen.has(rij.rekeningId) : alleenBijRekening) return false;
      if (categorieen) {
        // "geen" zoekt wat nog een categorie nodig heeft: een overboeking heeft er nooit een en telt dus niet mee.
        const sleutel = rij.categorieId ?? (rij.soort === 'intern' ? null : 'geen');
        if (sleutel === null || !categorieen.has(sleutel)) return false;
      }
      if (groepen && !(rij.groep !== null && groepen.has(normaliseer(rij.groep)))) return false;
      if (soorten && !soorten.has(rij.soort)) return false;
      if (v.eenmalig !== undefined && rij.eenmalig !== v.eenmalig) return false;
      if (v.van && rij.datum < v.van) return false;
      if (v.tot && rij.datum > v.tot) return false;
      const abs = Math.abs(rij.bedrag);
      if (v.min !== undefined && abs < v.min) return false;
      if (v.max !== undefined && abs > v.max) return false;
      return tokens.every((token, i) => zoek.includes(token) || bedragen[i] === abs);
    };

    const raak = this.regels.filter(voldoet);
    // Per soort, zoals het Dashboard telt: een teruggave op een uitgavencategorie verlaagt de uitgaven.
    let inkomsten = 0;
    let uitgaven = 0;
    let nogIndelen = 0;
    for (const { rij } of raak) {
      if (rij.soort === 'in') inkomsten += rij.bedrag;
      else if (rij.soort === 'uit') uitgaven -= rij.bedrag;
      else if (rij.soort === 'geen') nogIndelen += rij.bedrag;
    }

    let begin = 0;
    if (v.cursor) {
      const na = leesCursor(v.cursor);
      begin = raak.findIndex((r) => vergelijk(sleutelVan(r), na) > 0);
      if (begin === -1) begin = raak.length;
    }
    const pagina = raak.slice(begin, begin + v.limit);
    const laatste = pagina.at(-1);
    const volgende = laatste && begin + pagina.length < raak.length ? schrijfCursor(sleutelVan(laatste)) : null;

    return {
      rijen: pagina.map((r) => r.rij),
      aantal: raak.length,
      in: inkomsten,
      uit: uitgaven,
      geen: nogIndelen,
      volgende,
      toekomstig: this.boek.toekomstig,
    };
  }
}

const indexen = new WeakMap<Boek, TransactieIndex>();

/** Per boek één index; een nieuw boek (na verversen) krijgt vanzelf een nieuwe. */
export function indexVan(boek: Boek): TransactieIndex {
  let index = indexen.get(boek);
  if (!index) {
    index = new TransactieIndex(boek);
    indexen.set(boek, index);
  }
  return index;
}
