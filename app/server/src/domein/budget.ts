/**
 * Het budget: per maand begroot, werkelijk besteed en wat er over is, in de
 * lagen van het flexibele budget (vast, niet-maandelijks, flexibel, zakelijk,
 * sparen).
 *
 * "Begroot" komt uit Actual. "Besteed" rekent de app zelf uit de transacties,
 * met dezelfde regels als overal (overboekingen tellen niet, teruggaven
 * verrekend), zodat een bedrag hier hetzelfde is als op het Dashboard.
 * Maanden vóór de planstart hebben geen plan: daar was het budget een spiegel
 * van de uitgaven, en dat tonen we niet als een plan.
 */
import {
  type Budget,
  type BudgetCel,
  type BudgetLaag,
  type BudgetVoorstel,
  type BudgetVraag,
  BudgetVraagSchema,
  type Maand,
} from '@finos/shared';
import type { Boek } from './boek';
import { maandVan, plusMaanden } from './datum';
import { LAGENVOORSTEL } from './lagenvoorstel';
import type { Category } from './types';

/** De eerste maand met een echt plan (het opschonen begon in oktober 2026). */
export const PLANSTART: Maand = '2026-10';

const LAGEN: readonly BudgetLaag[] = ['vast', 'niet-maandelijks', 'flexibel', 'zakelijk', 'sparen'];

export type LaagKeuze = { laag: BudgetLaag | 'inkomen' | 'geen'; bron: 'voorstel' | 'eigen' | 'geschat' };

/** Hoe de app een categorie nu telt (zelfde regels als `Boek.soort`). */
function teltAls(boek: Boek, c: Category): 'inkomen' | 'intern' | 'uit' {
  if (c.is_income) return 'inkomen';
  return boek.indeling.vermogensGroepen.has(boek.groepVan(c)) ? 'intern' : 'uit';
}

/** De budgetlagen die passen bij hoe een categorie nu telt (leeg bij inkomen). */
export function lagenMogelijk(boek: Boek, c: Category): BudgetLaag[] {
  const telt = teltAls(boek, c);
  if (telt === 'inkomen') return [];
  return telt === 'intern' ? ['sparen'] : ['vast', 'niet-maandelijks', 'flexibel', 'zakelijk'];
}

/** Past een laag bij hoe de categorie nu telt? Anders zouden de budgettotalen afwijken van het Dashboard. */
function past(laag: LaagKeuze['laag'], telt: ReturnType<typeof teltAls>): boolean {
  if (telt === 'inkomen') return laag === 'inkomen';
  if (telt === 'intern') return laag === 'sparen' || laag === 'geen';
  return laag !== 'inkomen' && laag !== 'sparen' && laag !== 'geen';
}

/**
 * De laag van een categorie: jouw eigen keuze, anders het categorievoorstel,
 * anders een schatting. Een voorgestelde laag die niet past bij hoe de
 * categorie nu telt (het voorstel gaat uit van de indeling na fase 5) wordt
 * genegeerd, zodat het budget altijd optelt tot wat het Dashboard toont.
 */
export function laagVan(boek: Boek, c: Category, eigen: ReadonlyMap<string, BudgetLaag> = new Map()): LaagKeuze {
  const telt = teltAls(boek, c);
  const gekozen = eigen.get(c.id);
  if (gekozen && past(gekozen, telt)) return { laag: gekozen, bron: 'eigen' };
  const voorstel = LAGENVOORSTEL.get(`${boek.groepVan(c)}/${c.name}`);
  if (voorstel && past(voorstel, telt)) return { laag: voorstel, bron: 'voorstel' };
  if (telt === 'inkomen') return { laag: 'inkomen', bron: 'geschat' };
  if (telt === 'intern') return { laag: 'sparen', bron: 'geschat' };
  // Geld in hooguit vier van de laatste twaalf maanden (een jaarpremie, een keuring): niet-maandelijks.
  const maanden = uitgaveMaanden(boek).get(c.id) ?? 0;
  if (maanden > 0 && maanden <= NIET_MAANDELIJKS_MAX) return { laag: 'niet-maandelijks', bron: 'geschat' };
  return { laag: 'flexibel', bron: 'geschat' };
}

/** Zo vaak hooguit (in maanden per jaar) kost een niet-maandelijkse post geld. */
const NIET_MAANDELIJKS_MAX = 4;
const maandTellingen = new WeakMap<Boek, Map<string, number>>();

/** Per categorie: in hoeveel van de laatste twaalf volle maanden er geld uitging. */
function uitgaveMaanden(boek: Boek): Map<string, number> {
  const bekend = maandTellingen.get(boek);
  if (bekend) return bekend;
  const tot = maandVan(boek.vandaag);
  const van = plusMaanden(tot, -12);
  const perCategorie = new Map<string, Set<string>>();
  for (const t of boek.tx) {
    const m = maandVan(t.date);
    if (m < van || m >= tot || t.amount >= 0 || !t.category || boek.soort(t) !== 'uit') continue;
    const set = perCategorie.get(t.category) ?? new Set<string>();
    set.add(m);
    perCategorie.set(t.category, set);
  }
  const uit = new Map([...perCategorie].map(([id, m]) => [id, m.size]));
  maandTellingen.set(boek, uit);
  return uit;
}

const cel = (begroot: number | null, besteed: number): BudgetCel => ({
  begroot,
  besteed,
  over: begroot === null ? null : begroot - besteed,
});

/** Cellen per maand bij elkaar opgeteld; zonder plan blijft begroot `null`. */
function somCellen(rijen: readonly (readonly BudgetCel[])[], aantal: number): BudgetCel[] {
  return Array.from({ length: aantal }, (_, i) => {
    let besteed = 0;
    let begroot: number | null = null;
    for (const r of rijen) {
      const c = r[i];
      if (!c) continue;
      besteed += c.besteed;
      if (c.begroot !== null) begroot = (begroot ?? 0) + c.begroot;
    }
    return cel(begroot, besteed);
  });
}

export function bouwBudget(boek: Boek, vraag: BudgetVraag, eigen: ReadonlyMap<string, BudgetLaag> = new Map()): Budget {
  const v = BudgetVraagSchema.parse(vraag);
  const nu = maandVan(boek.vandaag);
  const aantal = v.maanden;
  const maanden = Array.from({ length: aantal }, (_, i) => plusMaanden(v.van ?? nu, i));
  const index = new Map(maanden.map((m, i) => [m, i]));
  const ruw = boek.snapshot.budget;
  const perMaand = new Map(ruw?.maanden.map((m) => [m.maand, new Map(m.regels.map((r) => [r.categorie, r]))]) ?? []);

  // Werkelijk per categorie per maand, en ontvangen per maand.
  const besteed = new Map<string, number[]>();
  const ontvangen = new Array<number>(aantal).fill(0);
  for (const t of boek.tx) {
    const i = index.get(maandVan(t.date));
    if (i === undefined || !t.category) continue;
    const soort = boek.soort(t);
    if (soort === 'in') {
      ontvangen[i] = (ontvangen[i] ?? 0) + t.amount;
      continue;
    }
    // Sparen is een categorie in een vermogensgroep (soort intern), niet een overboeking naar een pot.
    const sparen = soort === 'intern' && boek.kanIndelen(t);
    if (soort !== 'uit' && !sparen) continue;
    let rij = besteed.get(t.category);
    if (!rij) {
      rij = new Array<number>(aantal).fill(0);
      besteed.set(t.category, rij);
    }
    rij[i] = (rij[i] ?? 0) - t.amount;
  }

  const begrootVan = (categorie: string, maand: Maand): number | null => {
    if (maand < PLANSTART) return null;
    const regels = perMaand.get(maand);
    return regels ? (regels.get(categorie)?.begroot ?? 0) : null;
  };

  const groepNaam = new Map(boek.snapshot.groups.map((g) => [g.id, g.name]));
  const groepVolgorde = new Map(boek.snapshot.groups.map((g, i) => [g.id, i]));
  const lagen = new Map<BudgetLaag, Map<string, Budget['lagen'][number]['groepen'][number]['categorieen']>>();
  const inkomenBegroot = new Array<number | null>(aantal).fill(null);
  const categorieen = [...boek.snapshot.categories].sort(
    (a, b) => (groepVolgorde.get(a.group_id) ?? 0) - (groepVolgorde.get(b.group_id) ?? 0),
  );

  for (const c of categorieen) {
    const keuze = laagVan(boek, c, eigen);
    if (keuze.laag === 'geen') continue;
    if (keuze.laag === 'inkomen') {
      if (ruw?.soort !== 'tracking') continue;
      maanden.forEach((m, i) => {
        const b = begrootVan(c.id, m);
        if (b !== null) inkomenBegroot[i] = (inkomenBegroot[i] ?? 0) + b;
      });
      continue;
    }
    const werkelijk = besteed.get(c.id) ?? new Array<number>(aantal).fill(0);
    const cellen = maanden.map((m, i) => cel(begrootVan(c.id, m), werkelijk[i] ?? 0));
    // Een verborgen categorie zonder iets erop laten we weg; met iets erop tonen we haar wel, anders klopt het totaal niet.
    if (c.hidden && cellen.every((x) => x.besteed === 0 && !x.begroot)) continue;
    const groep = groepNaam.get(c.group_id) ?? 'Zonder groep';
    let perGroep = lagen.get(keuze.laag);
    if (!perGroep) {
      perGroep = new Map();
      lagen.set(keuze.laag, perGroep);
    }
    const lijst = perGroep.get(groep) ?? [];
    lijst.push({ id: c.id, naam: c.name, laagBron: keuze.bron, cellen });
    perGroep.set(groep, lijst);
  }

  const lagenUit: Budget['lagen'] = LAGEN.filter((l) => lagen.has(l)).map((laag) => {
    const groepen = [...(lagen.get(laag)?.entries() ?? [])].map(([groep, cats]) => ({
      groep,
      totaal: somCellen(
        cats.map((c) => c.cellen),
        aantal,
      ),
      categorieen: cats,
    }));
    return {
      laag,
      totaal: somCellen(
        groepen.map((g) => g.totaal),
        aantal,
      ),
      groepen,
    };
  });

  return {
    vandaag: boek.vandaag,
    soort: ruw?.soort ?? null,
    planStart: PLANSTART,
    maanden: maanden.map((maand) => ({ maand, lopend: maand === nu, plan: maand >= PLANSTART })),
    lagen: lagenUit,
    inkomen: maanden.map((_, i) => ({ begroot: inkomenBegroot[i] ?? null, ontvangen: ontvangen[i] ?? 0 })),
    uitgaven: somCellen(
      lagenUit.filter((l) => l.laag !== 'sparen').map((l) => l.totaal),
      aantal,
    ),
    gezondheid: budgetGezondheid(boek, eigen),
  };
}

/**
 * Wat het budget in Actual onbetrouwbaar maakt, over alle maanden: negatieve
 * begrotingen op uitgaven, begrotingen vooruit (alleen bij een envelopbudget),
 * en maanden vóór de planstart
 * waarin begroot gewoon gelijk is aan besteed.
 */
export function budgetGezondheid(boek: Boek, eigen: ReadonlyMap<string, BudgetLaag> = new Map()): Budget['gezondheid'] {
  const nu = maandVan(boek.vandaag);
  const uitgave = new Set(
    boek.snapshot.categories
      .filter((c) => {
        const l = laagVan(boek, c, eigen).laag;
        return l !== 'inkomen' && l !== 'geen';
      })
      .map((c) => c.id),
  );
  let negatieveBegrotingen = 0;
  let vooruitBegroot = 0;
  let gespiegeldeMaanden = 0;
  for (const m of boek.snapshot.budget?.maanden ?? []) {
    let spiegel = true;
    let ietsBegroot = false;
    for (const r of m.regels) {
      if (!uitgave.has(r.categorie)) continue;
      if (r.begroot < 0) negatieveBegrotingen += 1;
      // Bij een envelopbudget is vooruit begroten geld wegzetten dat er nog niet is; bij tracking is het gewoon het plan.
      if (boek.snapshot.budget?.soort === 'envelope' && m.maand > nu && r.begroot !== 0) vooruitBegroot += 1;
      if (r.begroot !== 0) ietsBegroot = true;
      if (r.begroot !== -r.besteed) spiegel = false;
    }
    if (m.maand < PLANSTART && ietsBegroot && spiegel) gespiegeldeMaanden += 1;
  }
  return { negatieveBegrotingen, vooruitBegroot, gespiegeldeMaanden };
}

/** Afronden op `stap` centen (standaard € 5), nooit onder nul. */
export function rondAf(centen: number, stap = 500): number {
  return Math.max(0, Math.round(centen / stap) * stap);
}

/**
 * Een voorstel voor een schoon budget vanaf de planstart: per categorie het
 * gemiddelde van de laatste zes volle maanden (niet-maandelijkse uitgaven:
 * twaalf maanden, zodat een jaarlijkse rekening over het jaar gespreid wordt),
 * zonder `#eenmalig`, afgerond op € 5. Alleen lezen: dit verandert niets.
 */
export function budgetVoorstel(
  boek: Boek,
  eigen: ReadonlyMap<string, BudgetLaag> = new Map(),
  eigenBedragen: ReadonlyMap<string, number> = new Map(),
): BudgetVoorstel {
  const nu = maandVan(boek.vandaag);
  const tot = plusMaanden(nu, -1);
  const van = plusMaanden(nu, -6);
  const jaarVan = plusMaanden(nu, -12);
  const somZes = new Map<string, number>();
  const somJaar = new Map<string, number>();
  const actief = new Map<string, Set<Maand>>();
  let inkomen = 0;
  let eenmalig = 0;
  for (const t of boek.tx) {
    const maand = maandVan(t.date);
    if (maand < jaarVan || maand > tot || !t.category) continue;
    const soort = boek.soort(t);
    const sparen = soort === 'intern' && boek.kanIndelen(t);
    if (soort !== 'in' && soort !== 'uit' && !sparen) continue;
    if (boek.eenmalig(t)) {
      if (maand >= van) eenmalig += 1;
      continue;
    }
    if (soort === 'in') {
      if (maand >= van) inkomen += t.amount;
      continue;
    }
    somJaar.set(t.category, (somJaar.get(t.category) ?? 0) - t.amount);
    if (maand >= van) {
      somZes.set(t.category, (somZes.get(t.category) ?? 0) - t.amount);
      const set = actief.get(t.category) ?? new Set<Maand>();
      set.add(maand);
      actief.set(t.category, set);
    }
  }

  const groepNaam = new Map(boek.snapshot.groups.map((g) => [g.id, g.name]));
  const perLaag = new Map<BudgetLaag, BudgetVoorstel['lagen'][number]['categorieen']>();
  for (const c of boek.snapshot.categories) {
    const keuze = laagVan(boek, c, eigen);
    if (keuze.laag === 'inkomen' || keuze.laag === 'geen') continue;
    const jaar = keuze.laag === 'niet-maandelijks';
    const gemiddeld = Math.round(jaar ? (somJaar.get(c.id) ?? 0) / 12 : (somZes.get(c.id) ?? 0) / 6);
    const voorstel = rondAf(gemiddeld);
    if (gemiddeld === 0 && c.hidden && !eigenBedragen.has(c.id)) continue;
    const lijst = perLaag.get(keuze.laag) ?? [];
    const eigenBedrag = eigenBedragen.get(c.id) ?? null;
    const zonderKeuze = laagVan(boek, c).laag;
    lijst.push({
      id: c.id,
      naam: c.name,
      groep: groepNaam.get(c.group_id) ?? 'Zonder groep',
      laagBron: keuze.bron,
      gemiddeld: gemiddeld === 0 ? 0 : gemiddeld,
      voorstel,
      eigen: eigenBedrag,
      bedrag: eigenBedrag ?? voorstel,
      laagVoorstel: zonderKeuze === 'inkomen' || zonderKeuze === 'geen' ? keuze.laag : zonderKeuze,
      lagenMogelijk: lagenMogelijk(boek, c),
      maandenActief: actief.get(c.id)?.size ?? 0,
    });
    perLaag.set(keuze.laag, lijst);
  }
  const lagen = LAGEN.filter((l) => perLaag.has(l)).map((laag) => {
    const categorieen = (perLaag.get(laag) ?? []).sort(
      (a, b) => b.voorstel - a.voorstel || a.naam.localeCompare(b.naam, 'nl'),
    );
    return { laag, totaal: categorieen.reduce((s, c) => s + c.bedrag, 0), categorieen };
  });
  const uitgaven = lagen.filter((l) => l.laag !== 'sparen').reduce((s, l) => s + l.totaal, 0);
  const sparen = lagen.find((l) => l.laag === 'sparen')?.totaal ?? 0;
  const inkomenGemiddeld = Math.round(inkomen / 6);
  return {
    vandaag: boek.vandaag,
    basis: { van, tot, maanden: 6, jaarVan },
    plan: { van: PLANSTART, tot: plusMaanden(PLANSTART, 11) },
    afronding: 500,
    lagen,
    inkomen: inkomenGemiddeld,
    uitgaven,
    sparen,
    ruimte: inkomenGemiddeld - uitgaven - sparen,
    eenmalig,
  };
}
