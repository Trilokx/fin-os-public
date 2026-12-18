/**
 * Terugkerende betalingen en inkomsten, herkend uit de transacties: vaste
 * lasten, abonnementen, salaris. Alleen lezen.
 *
 * Een reeks hoort bij elkaar als de bank dezelfde incassant en machtiging
 * noemt (het betrouwbaarst), of anders dezelfde schone naam en richting heeft.
 * Een ritme (week, maand, kwartaal, jaar) telt als minstens 70% van de
 * tussenpozen erbinnen valt. Zo kwamen 17 van de 18 handmatig vastgelegde
 * vaste lasten terug.
 */
import type { IsoDatum, Reeks, Ritme, Terugkerend } from '@finos/shared';
import { leesIncasso } from './bankgegevens';
import type { Boek } from './boek';
import { dagenInMaand, dagenVerschil, dagVan, maandVan, plusDagen, plusMaanden } from './datum';
import { rond } from './hulp';
import { schemaPast } from './schemas';
import { maakRij } from './transacties';
import type { Transaction } from './types';
import { ONBEKENDE_TEGENPARTIJ } from './winkel';

/** Zo ver kijken we terug: genoeg voor een jaarlijkse betaling die twee keer voorkwam. */
const TERUG_MAANDEN = 25;

const RITMES: ReadonlyArray<{ ritme: Ritme; van: number; tot: number; marge: number; minimaal: number }> = [
  { ritme: 'week', van: 5, tot: 9, marge: 3, minimaal: 4 },
  { ritme: 'maand', van: 26, tot: 35, marge: 7, minimaal: 3 },
  { ritme: 'kwartaal', van: 84, tot: 97, marge: 14, minimaal: 3 },
  { ritme: 'jaar', van: 350, tot: 380, marge: 30, minimaal: 2 },
];

const PER_MAAND: Record<Ritme, number> = { week: 52 / 12, maand: 1, kwartaal: 1 / 3, jaar: 1 / 12 };
const MAANDEN_PER: Record<Exclude<Ritme, 'week'>, number> = { maand: 1, kwartaal: 3, jaar: 12 };

/** Woorden in een categorie of groep die op een abonnement wijzen. */
const ABONNEMENT = /abonnement|streaming|software|apple|spotify|netflix|ai-|telecom|internet/i;

interface Moment {
  datum: IsoDatum;
  bedrag: number;
  t: Transaction;
}

function mediaan(getallen: readonly number[]): number {
  const s = [...getallen].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : rond(((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2);
}

function meestVoorkomend<T>(waarden: readonly T[]): T | undefined {
  const tel = new Map<T, number>();
  let beste: T | undefined;
  for (const w of waarden) {
    const n = (tel.get(w) ?? 0) + 1;
    tel.set(w, n);
    if (beste === undefined || n > (tel.get(beste) ?? 0)) beste = w;
  }
  return beste;
}

function bepaalRitme(tussen: readonly number[], aantal: number): (typeof RITMES)[number] | null {
  if (tussen.length === 0) return null;
  const midden = mediaan(tussen);
  for (const r of RITMES) {
    if (midden < r.van || midden > r.tot || aantal < r.minimaal) continue;
    const binnen = tussen.filter((d) => d >= r.van && d <= r.tot).length;
    if (binnen / tussen.length >= 0.7) return r;
  }
  return null;
}

/** De volgende verwachte datum na `datum`, op de gewone dag van de maand. */
function volgendeNa(datum: IsoDatum, ritme: Ritme, dag: number | null): IsoDatum {
  if (ritme === 'week') return plusDagen(datum, 7);
  const maand = plusMaanden(maandVan(datum), MAANDEN_PER[ritme]);
  const d = Math.min(dag ?? dagVan(datum), dagenInMaand(maand));
  return `${maand}-${String(d).padStart(2, '0')}`;
}

/**
 * Groepeer momenten op bedrag: een bedrag hoort bij een groep als het binnen
 * 15% (minstens € 1,50) van de eerste van die groep ligt.
 */
function clusterOpBedrag(momenten: readonly Moment[]): Moment[][] {
  const gesorteerd = [...momenten].sort((a, b) => Math.abs(a.bedrag) - Math.abs(b.bedrag));
  const clusters: Moment[][] = [];
  let huidig: Moment[] = [];
  let basis = 0;
  for (const m of gesorteerd) {
    const bedrag = Math.abs(m.bedrag);
    if (huidig.length > 0 && bedrag - basis <= Math.max(150, basis * 0.15)) {
      huidig.push(m);
      continue;
    }
    if (huidig.length > 0) clusters.push(huidig);
    huidig = [m];
    basis = bedrag;
  }
  if (huidig.length > 0) clusters.push(huidig);
  return clusters;
}

/** Algemene eerste woorden die niets over de tegenpartij zeggen. */
const ALGEMEEN = new Set([
  'stichting',
  'stg',
  'kosten',
  'gem',
  'de',
  'het',
  'van',
  'bv',
  'nv',
  'paypal',
  'apple',
  'google',
]);

/**
 * De naam als sleutel: kaartbetalingen noemen er vaak de plaats achter
 * ("Chatgpt Subscr Dublin", "… San Francisco"), dus het eerste woord telt,
 * behalve een algemeen woord; dan de eerste twee. De splitsing op bedrag
 * houdt verschillende diensten onder dezelfde naam uit elkaar.
 */
export function naamSleutel(naam: string): string {
  const woorden = naam
    .toLocaleLowerCase('nl')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const eerste = woorden[0] ?? '';
  if (eerste.length >= 4 && !ALGEMEEN.has(eerste)) return eerste;
  return woorden.slice(0, 2).join(' ');
}

/** Wat de gebruiker over een reeks besliste. */
export type Oordelen = ReadonlyMap<string, 'bevestigd' | 'genegeerd'>;

export function herkenTerugkerend(boek: Boek, oordelen: Oordelen = new Map()): Terugkerend {
  const vanaf = `${plusMaanden(maandVan(boek.vandaag), -TERUG_MAANDEN)}-01`;
  const groepen = new Map<string, { naam: string; herkend: 'incasso' | 'naam'; momenten: Moment[] }>();
  for (const t of boek.tx) {
    if (t.date < vanaf || !boek.kanIndelen(t) || t.amount === 0) continue;
    const richting = t.amount < 0 ? 'uit' : 'in';
    const naam = maakRij(boek, t).naam;
    const incasso = leesIncasso(t.notes);
    let sleutel: string;
    if (incasso) sleutel = `inc:${richting}:${incasso.incassant}:${incasso.machtiging ?? ''}`;
    else if (naam !== ONBEKENDE_TEGENPARTIJ) sleutel = `naam:${richting}:${naamSleutel(naam)}`;
    else continue;
    const g = groepen.get(sleutel) ?? { naam, herkend: incasso ? 'incasso' : 'naam', momenten: [] };
    g.naam = naam; // de nieuwste naam wint (transacties lopen op datum)
    g.momenten.push({ datum: t.date, bedrag: t.amount, t });
    groepen.set(sleutel, g);
  }

  // Op naam herkend: splits op bedrag. Via PayPal of Apple lopen meerdere abonnementen onder één naam;
  // elk bedrag is dan een eigen reeks. Eén groep zonder splitsing houdt de sleutel zonder bedrag.
  const kandidaten: Array<{ sleutel: string; naam: string; herkend: 'incasso' | 'naam'; momenten: Moment[] }> = [];
  for (const [sleutel, g] of groepen) {
    if (g.herkend === 'incasso') {
      kandidaten.push({ sleutel, ...g });
      continue;
    }
    const clusters = clusterOpBedrag(g.momenten);
    for (const c of clusters) {
      const suffix = clusters.length > 1 ? `~${Math.round(mediaan(c.map((m) => Math.abs(m.bedrag))) / 500) * 5}` : '';
      kandidaten.push({ sleutel: `${sleutel}${suffix}`, naam: g.naam, herkend: 'naam', momenten: c });
    }
  }

  const reeksen: Reeks[] = [];
  for (const g of kandidaten) {
    const sleutel = g.sleutel;
    // Meerdere keren op één dag telt als één keer.
    const perDag = new Map<IsoDatum, Moment>();
    for (const m of [...g.momenten].sort((a, b) => a.datum.localeCompare(b.datum))) {
      const bestaand = perDag.get(m.datum);
      perDag.set(m.datum, bestaand ? { ...bestaand, bedrag: bestaand.bedrag + m.bedrag } : m);
    }
    const momenten = [...perDag.values()];
    const tussen = momenten.slice(1).map((m, i) => dagenVerschil(momenten[i]?.datum ?? m.datum, m.datum));
    const r = bepaalRitme(tussen, momenten.length);
    if (!r) continue;
    const bedragen = momenten.map((m) => Math.abs(m.bedrag));
    const laatsteZes = bedragen.slice(-6);
    const bedrag = mediaan(bedragen.slice(-3));
    const bedragMin = Math.min(...laatsteZes);
    const bedragMax = Math.max(...laatsteZes);
    if (bedrag === 0) continue;
    // Op naam herkend (geen incasso): alleen als het bedrag redelijk vast is, anders is het gewoon een vaste winkel.
    if (g.herkend === 'naam' && (bedragMax - bedragMin) / bedrag > 0.5) continue;
    const vast = bedragMax - bedragMin <= Math.max(100, bedrag * 0.1);
    const dag = r.ritme === 'week' ? null : mediaan(momenten.slice(-6).map((m) => dagVan(m.datum)));
    const laatsteMoment = momenten.at(-1);
    if (!laatsteMoment) continue;
    const laatste = laatsteMoment.datum;
    const verwacht = volgendeNa(laatste, r.ritme, dag);
    const cyclus = r.ritme === 'week' ? 7 : MAANDEN_PER[r.ritme] * 30;
    const gebruiker = oordelen.get(sleutel) ?? null;
    let status: Reeks['status'] = 'actief';
    if (dagenVerschil(verwacht, boek.vandaag) > r.marge) {
      // Uitgebleven. Te lang geleden is een gestopte reeks; die tonen we alleen als je hem bevestigde.
      if (dagenVerschil(laatste, boek.vandaag) > cyclus * 2.5 && gebruiker !== 'bevestigd') continue;
      status = 'gemist';
    }
    const richting = laatsteMoment.bedrag < 0 ? 'uit' : 'in';
    const categorieId = meestVoorkomend(momenten.map((m) => m.t.category ?? null)) ?? null;
    const categorie = boek.categorie(categorieId);
    const groepNaam = categorie ? boek.groepVan(categorie) : '';
    const vorige = bedragen.slice(-4, -1);
    const vorigMidden = vorige.length > 0 ? mediaan(vorige) : null;
    const nieuwste = bedragen.at(-1) ?? bedrag;
    const prijsstijging =
      vorigMidden !== null && nieuwste > vorigMidden * 1.03 && nieuwste - vorigMidden >= 100
        ? { van: vorigMidden, naar: nieuwste, datum: laatste }
        : null;
    const perMaand = rond(bedrag * PER_MAAND[r.ritme]);
    const betalerId = meestVoorkomend(momenten.map((m) => m.t.payee).filter((p): p is string => Boolean(p))) ?? null;
    reeksen.push({
      sleutel,
      naam: g.naam,
      // Hetzelfde logo als de laatste transactie van de reeks in de lijst krijgt.
      logo: maakRij(boek, laatsteMoment.t).logo,
      richting,
      ritme: r.ritme,
      bedrag,
      bedragMin,
      bedragMax,
      vast,
      dag,
      laatste,
      volgende: verwacht,
      status,
      abonnement:
        richting === 'uit' &&
        vast &&
        (r.ritme === 'maand' || r.ritme === 'jaar') &&
        (perMaand <= 5_000 || ABONNEMENT.test(`${groepNaam} ${categorie?.name ?? ''}`)),
      sparen: richting === 'uit' && boek.soort(laatsteMoment.t) === 'intern',
      categorieId,
      categorie: categorie?.name ?? null,
      rekening: boek.rekening(laatsteMoment.t.account)?.name ?? '',
      aantal: momenten.length,
      perMaand,
      prijsstijging,
      gebruiker,
      herkend: g.herkend,
      rekeningId: laatsteMoment.t.account,
      betalerId,
      schema: null,
    });
  }

  // De terugkerende posten in Actual erbij: elke post hoort bij hoogstens één reeks (de grootste die past).
  const posten = boek.snapshot.schedules ?? [];
  const gekoppeld = new Set<string>();
  for (const r of [...reeksen].sort((a, b) => b.perMaand - a.perMaand)) {
    const s = posten.find((p) => !gekoppeld.has(p.id) && schemaPast(p, r));
    if (!s) continue;
    gekoppeld.add(s.id);
    r.schema = { id: s.id, naam: s.name ?? r.naam, volgende: s.next_date };
  }
  reeksen.sort((a, b) => b.perMaand - a.perMaand || a.naam.localeCompare(b.naam, 'nl'));

  const zichtbaar = reeksen.filter((r) => r.gebruiker !== 'genegeerd');
  const tot = plusDagen(boek.vandaag, 30);
  const komend: Terugkerend['komend'] = [];
  for (const r of zichtbaar) {
    // Een gemiste reeks verwachten we alsnog; daarna in het gewone ritme verder.
    let datum = r.volgende;
    let gemist = r.status === 'gemist';
    while (datum <= tot) {
      if (datum >= boek.vandaag || gemist) {
        komend.push({
          datum,
          sleutel: r.sleutel,
          naam: r.naam,
          logo: r.logo,
          categorie: r.categorie,
          bedrag: r.richting === 'uit' ? -r.bedrag : r.bedrag,
          gemist,
        });
      }
      gemist = false;
      datum = volgendeNa(datum, r.ritme, r.dag);
    }
  }
  komend.sort((a, b) => a.datum.localeCompare(b.datum) || a.naam.localeCompare(b.naam, 'nl'));

  const som = (lijst: readonly Reeks[]) => lijst.reduce((s, r) => s + r.perMaand, 0);
  const actief = zichtbaar.filter((r) => r.status === 'actief');
  return {
    vandaag: boek.vandaag,
    reeksen: zichtbaar,
    komend,
    totalen: {
      uitPerMaand: som(actief.filter((r) => r.richting === 'uit' && !r.sparen)),
      inPerMaand: som(actief.filter((r) => r.richting === 'in')),
      abonnementenPerMaand: som(actief.filter((r) => r.abonnement)),
      sparenPerMaand: som(actief.filter((r) => r.sparen)),
    },
    genegeerd: reeksen.filter((r) => r.gebruiker === 'genegeerd'),
    schemasZonderReeks: posten
      .filter((p) => !gekoppeld.has(p.id) && !p.completed)
      .map((p) => ({ id: p.id, naam: p.name ?? 'Zonder naam', volgende: p.next_date })),
  };
}
