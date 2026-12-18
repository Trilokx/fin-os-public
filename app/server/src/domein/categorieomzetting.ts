/**
 * De categorie-opschoning: een voorstel voor de nieuwe categorieboom als plan
 * van stappen in Actual.
 *
 * Per nieuwe categorie blijft de eerste huidige categorie uit `van` bestaan
 * (zelfde id: transacties, regels en begrotingen blijven eraan hangen); de
 * rest gaat erin op via Actual's verwijderen-met-overdracht, dat transacties
 * meeneemt en begrotingen in het huidige budgettype optelt. Regels wijzen nog
 * naar de oude id en worden expliciet omgezet. Groepen worden waar het kan
 * hergebruikt (hernoemd); lege oude groepen verdwijnen.
 *
 * Een systeemcategorie (Starting Balances) houdt haar naam: Actual zoekt die
 * op naam bij het maken van een beginsaldo.
 */
import type { RuweRegel } from './regelmodel';
import { regelCategorie } from './regelmodel';
import type { Snapshot } from './types';

const nieuwId = (naam: string) => `groep-${naam.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export interface Voorstel {
  groepen: Array<{
    naam: string;
    telt_als: 'inkomen' | 'uitgave' | 'vermogen' | 'intern';
    categorieen: Array<{ naam: string; van: string[]; systeem?: boolean }>;
  }>;
}

export type Stap =
  | { soort: 'groep-hernoemen'; id: string; van: string; naar: string }
  | { soort: 'groep-maken'; sleutel: string; naam: string }
  | { soort: 'samenvoegen'; id: string; naam: string; naarId: string; naarNaam: string }
  | { soort: 'categorie-tijdelijk'; id: string; naam: string }
  | { soort: 'categorie-zetten'; id: string; naam: string; groep: string }
  | { soort: 'regel-omzetten'; id: string; van: string; naar: string }
  | { soort: 'groep-verwijderen'; id: string; naam: string };

export interface Omzetting {
  stappen: Stap[];
  /** Per huidige categorie-id de id waar ze in opgaat (zichzelf als ze blijft). */
  naar: Record<string, string>;
  /** Hoe de categorieën er na afloop uit moeten zien: id → "Groep/Naam". */
  verwacht: Record<string, string>;
  /** Groepen die geen uitgave zijn (vermogen of intern), op de nieuwe naam. */
  nietUitgave: string[];
  fouten: string[];
  telling: { categorieenVoor: number; categorieenNa: number; groepenVoor: number; groepenNa: number };
}

/** Een groep die (nog) gemaakt moet worden heeft nog geen id: verwijs ernaar met deze sleutel. */
export const nieuweGroep = (naam: string) => `nieuw:${naam}`;

export function planOmzetting(s: Snapshot, voorstel: Voorstel, regels: readonly RuweRegel[]): Omzetting {
  const fouten: string[] = [];
  const groepNaam = new Map(s.groups.map((g) => [g.id, g.name]));
  const pad = (c: { name: string; group_id: string }) => `${groepNaam.get(c.group_id) ?? '?'}/${c.name}`;
  const opPad = new Map(s.categories.map((c) => [pad(c), c]));
  const gezien = new Set<string>();

  // Per nieuwe categorie: welke huidige erin opgaan, en in welke nieuwe groep.
  const doelen: Array<{ groep: string; naam: string; systeem: boolean; ids: string[] }> = [];
  for (const g of voorstel.groepen) {
    for (const c of g.categorieen) {
      const ids: string[] = [];
      for (const v of c.van) {
        const cat = opPad.get(v);
        if (!cat) fouten.push(`"${v}" bestaat niet (meer) in Actual.`);
        else if (gezien.has(cat.id)) fouten.push(`"${v}" staat twee keer in het voorstel.`);
        else {
          gezien.add(cat.id);
          ids.push(cat.id);
        }
      }
      if (ids.length > 0) doelen.push({ groep: g.naam, naam: c.naam, systeem: Boolean(c.systeem), ids });
    }
  }
  for (const c of s.categories) if (!gezien.has(c.id)) fouten.push(`"${pad(c)}" staat niet in het voorstel.`);

  const catById = new Map(s.categories.map((c) => [c.id, c]));
  for (const d of doelen) {
    const soorten = new Set(d.ids.map((id) => Boolean(catById.get(id)?.is_income)));
    if (soorten.size > 1) fouten.push(`"${d.groep}/${d.naam}" mengt inkomsten en uitgaven; dat staat Actual niet toe.`);
  }

  // Groepen: hergebruik per nieuwe groep de oude groep waar de meeste van haar categorieën vandaan komen.
  const telling = new Map<string, Map<string, number>>();
  for (const d of doelen)
    for (const id of d.ids) {
      const oud = catById.get(id)?.group_id ?? '';
      const per = telling.get(d.groep) ?? new Map<string, number>();
      per.set(oud, (per.get(oud) ?? 0) + 1);
      telling.set(d.groep, per);
    }
  const kandidaten = [...telling].flatMap(([nieuw, per]) => [...per].map(([oud, n]) => ({ nieuw, oud, n })));
  kandidaten.sort((a, b) => b.n - a.n || a.nieuw.localeCompare(b.nieuw));
  const groepId = new Map<string, string>();
  const hergebruikt = new Set<string>();
  for (const k of kandidaten) {
    if (groepId.has(k.nieuw) || hergebruikt.has(k.oud)) continue;
    groepId.set(k.nieuw, k.oud);
    hergebruikt.add(k.oud);
  }

  const stappen: Stap[] = [];
  for (const g of voorstel.groepen) {
    const oud = groepId.get(g.naam);
    if (oud && groepNaam.get(oud) !== g.naam)
      stappen.push({ soort: 'groep-hernoemen', id: oud, van: groepNaam.get(oud) ?? '', naar: g.naam });
  }
  for (const g of voorstel.groepen) {
    if (!groepId.has(g.naam) && telling.has(g.naam)) {
      stappen.push({ soort: 'groep-maken', sleutel: nieuweGroep(g.naam), naam: g.naam });
      groepId.set(g.naam, nieuweGroep(g.naam));
    }
  }

  // Samenvoegen: wat blijft is de eerste uit `van`.
  const naar: Record<string, string> = {};
  for (const d of doelen) {
    const [blijft, ...weg] = d.ids;
    if (!blijft) continue;
    naar[blijft] = blijft;
    for (const id of weg) {
      naar[id] = blijft;
      stappen.push({
        soort: 'samenvoegen',
        id,
        naam: pad(catById.get(id) as { name: string; group_id: string }),
        naarId: blijft,
        naarNaam: `${d.groep}/${d.naam}`,
      });
    }
  }

  // Eerst alle blijvers een tijdelijke unieke naam, dan naar hun groep met de nieuwe naam: zo botst
  // geen naam met een categorie die nog in die groep staat.
  const verwacht: Record<string, string> = {};
  doelen.forEach((d, i) => {
    const blijft = d.ids[0];
    if (!blijft) return;
    const cat = catById.get(blijft);
    const naam = d.systeem ? (cat?.name ?? d.naam) : d.naam;
    verwacht[blijft] = `${d.groep}/${naam}`;
    if (cat && (cat.name !== naam || groepId.get(d.groep) !== cat.group_id))
      stappen.push({ soort: 'categorie-tijdelijk', id: blijft, naam: `~omzetting ${i + 1}` });
  });
  for (const d of doelen) {
    const blijft = d.ids[0];
    if (!blijft) continue;
    const cat = catById.get(blijft);
    const naam = d.systeem ? (cat?.name ?? d.naam) : d.naam;
    const groep = groepId.get(d.groep) ?? '';
    if (cat && (cat.name !== naam || groep !== cat.group_id))
      stappen.push({ soort: 'categorie-zetten', id: blijft, naam, groep });
  }

  for (const r of regels) {
    const c = regelCategorie(r);
    const nieuw = c ? naar[c] : undefined;
    if (c && nieuw && nieuw !== c) stappen.push({ soort: 'regel-omzetten', id: r.id, van: c, naar: nieuw });
  }

  for (const g of s.groups)
    if (!hergebruikt.has(g.id)) stappen.push({ soort: 'groep-verwijderen', id: g.id, naam: g.name });

  return {
    stappen,
    naar,
    verwacht,
    nietUitgave: voorstel.groepen
      .filter((g) => g.telt_als === 'vermogen' || g.telt_als === 'intern')
      .map((g) => g.naam),
    fouten,
    telling: {
      categorieenVoor: s.categories.length,
      categorieenNa: doelen.length,
      groepenVoor: s.groups.length,
      groepenNa: new Set(doelen.map((d) => d.groep)).size,
    },
  };
}

/**
 * De stappen toepassen op (een kopie van) de gegevens, zoals Actual het doet:
 * samenvoegen verplaatst transacties en telt de begrotingen op, de rest
 * hernoemt en verplaatst. Voor de demo-bron en om de gevolgen te berekenen.
 * `nieuweIds` geeft het id voor een groep die gemaakt wordt.
 */
export function pasToe(
  s: Snapshot,
  regels: RuweRegel[],
  stappen: readonly Stap[],
  nieuweIds: (naam: string) => string = nieuwId,
): Record<string, string> {
  const groepen: Record<string, string> = {};
  const groep = (id: string) => groepen[id] ?? id;
  const cat = (id: string) => {
    const c = s.categories.find((x) => x.id === id);
    if (!c) throw new Error(`Categorie ${id} niet gevonden`);
    return c;
  };
  for (const st of stappen) {
    if (st.soort === 'groep-hernoemen') {
      const g = s.groups.find((x) => x.id === st.id);
      if (!g) throw new Error('Groep niet gevonden');
      g.name = st.naar;
    } else if (st.soort === 'groep-maken') {
      if (s.groups.some((g) => g.name === st.naam)) throw new Error('Groep bestaat al');
      const id = nieuweIds(st.naam);
      s.groups.push({ id, name: st.naam });
      groepen[st.sleutel] = id;
    } else if (st.soort === 'samenvoegen') {
      cat(st.id);
      cat(st.naarId);
      for (const t of s.tx) if (t.category === st.id) t.category = st.naarId;
      for (const m of s.budget?.maanden ?? []) {
        const weg = m.regels.find((r) => r.categorie === st.id);
        const blijft = m.regels.find((r) => r.categorie === st.naarId);
        if (weg && blijft) blijft.begroot += weg.begroot;
        m.regels = m.regels.filter((r) => r.categorie !== st.id);
      }
      s.categories = s.categories.filter((c) => c.id !== st.id);
    } else if (st.soort === 'categorie-tijdelijk') {
      cat(st.id).name = st.naam;
    } else if (st.soort === 'categorie-zetten') {
      const c = cat(st.id);
      const doel = groep(st.groep);
      if (
        s.categories.some((x) => x.id !== c.id && x.group_id === doel && x.name.toUpperCase() === st.naam.toUpperCase())
      )
        throw new Error(`Categorie '${st.naam}' bestaat al in die groep`);
      c.name = st.naam;
      c.group_id = doel;
    } else if (st.soort === 'regel-omzetten') {
      const r = regels.find((x) => x.id === st.id);
      if (!r) throw new Error('Regel niet gevonden');
      r.actions = r.actions.map((a) =>
        a.op === 'set' && a.field === 'category' && a.value === st.van ? { ...a, value: st.naar } : a,
      );
    } else if (st.soort === 'groep-verwijderen') {
      if (s.categories.some((c) => c.group_id === st.id)) throw new Error('Groep is niet leeg');
      s.groups = s.groups.filter((g) => g.id !== st.id);
    }
  }
  return groepen;
}
