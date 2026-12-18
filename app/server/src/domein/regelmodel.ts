/**
 * Alle regels uit Actual, zoals ze zijn: voorwaarden en acties. De app kan
 * ze lezen, nagaan wat ze raken, en de gewone vorm ("omschrijving bevat of
 * past bij …, dan categorie …") bewerken.
 *
 * Evalueren gebeurt zoals Actual het doet (`rules/condition.ts`): tekst in
 * kleine letters, ook het patroon van "past bij"; een bedrag met de optie
 * `outflow` telt alleen geld dat eruit gaat, als positief bedrag.
 */
import { z } from 'zod';
import type { Boek } from './boek';
import type { Transaction } from './types';

export const RuweRegelSchema = z.object({
  id: z.string(),
  stage: z.enum(['pre', 'post']).nullable().catch(null),
  conditionsOp: z.enum(['and', 'or']).catch('and'),
  conditions: z.array(
    z.object({
      field: z.string(),
      op: z.string(),
      value: z.unknown(),
      options: z.record(z.string(), z.unknown()).nullish(),
    }),
  ),
  actions: z.array(
    z.object({
      field: z.string().nullish(),
      op: z.string(),
      value: z.unknown(),
      options: z.record(z.string(), z.unknown()).nullish(),
    }),
  ),
});
export type RuweRegel = z.infer<typeof RuweRegelSchema>;
type Voorwaarde = RuweRegel['conditions'][number];

/** De oude eenvoudige vorm ("omschrijving bevat …, dan categorie …"), of `null`. */
export function alsEenvoudig(r: RuweRegel): { id: string; tekst: string; categorie: string | null } | null {
  if (r.stage !== null) return null;
  const [voorwaarde, ...meer] = r.conditions;
  const [actie, ...andere] = r.actions;
  if (!voorwaarde || !actie || meer.length > 0 || andere.length > 0 || voorwaarde.options || actie.options) return null;
  if (voorwaarde.field !== 'imported_payee' || voorwaarde.op !== 'contains' || typeof voorwaarde.value !== 'string')
    return null;
  if (actie.op !== 'set' || actie.field !== 'category') return null;
  return { id: r.id, tekst: voorwaarde.value, categorie: typeof actie.value === 'string' ? actie.value : null };
}

/** Wat bij het vergelijken telt; Actual kan er velden aan toevoegen die we niet sturen. */
export function regelKern(r: RuweRegel): string {
  return JSON.stringify({
    id: r.id,
    stage: r.stage,
    conditionsOp: r.conditionsOp,
    conditions: r.conditions.map((c) => ({ field: c.field, op: c.op, value: c.value, options: c.options ?? null })),
    actions: r.actions.map((a) => ({ field: a.field ?? null, op: a.op, value: a.value ?? null })),
  });
}

const TEKSTVELDEN = new Set(['imported_payee', 'notes']);
const TEKSTOPS = new Set(['contains', 'matches', 'is', 'doesNotContain', 'isNot']);
const BEDRAGOPS = new Set(['is', 'gt', 'gte', 'lt', 'lte', 'isbetween', 'isapprox']);

/** Een geldig patroon voor "past bij", zoals Actual het gebruikt (in kleine letters); `null` als het ongeldig is. */
export function patroon(waarde: string): RegExp | null {
  try {
    return new RegExp(waarde.toLowerCase());
  } catch {
    return null;
  }
}

/** Bedrag zoals Actual het in een voorwaarde bewaart: een getal, of `{num1, num2}` bij `isbetween`. */
function bedragWaarde(v: unknown): { een: number } | { van: number; tot: number } | null {
  if (typeof v === 'number') return { een: v };
  if (v && typeof v === 'object' && 'num1' in v && 'num2' in v) {
    const { num1, num2 } = v as { num1: unknown; num2: unknown };
    if (typeof num1 === 'number' && typeof num2 === 'number')
      return { van: Math.min(num1, num2), tot: Math.max(num1, num2) };
  }
  return null;
}

/** De voorwaarde als functie op een transactie; `null` als de app haar niet kan beoordelen. */
function toetsVoor(c: Voorwaarde): ((t: Transaction) => boolean) | null {
  if (TEKSTVELDEN.has(c.field) && TEKSTOPS.has(c.op) && typeof c.value === 'string') {
    const veld = (t: Transaction) => ((c.field === 'notes' ? t.notes : t.imported_payee) ?? '').toLowerCase();
    const w = c.value.toLowerCase();
    if (c.op === 'matches') {
      const re = patroon(c.value);
      return re ? (t) => re.test(veld(t)) : () => false;
    }
    if (c.op === 'contains') return (t) => veld(t).includes(w);
    if (c.op === 'doesNotContain') return (t) => !veld(t).includes(w);
    if (c.op === 'is') return (t) => veld(t) === w;
    return (t) => veld(t) !== w;
  }
  if (c.field === 'amount' && BEDRAGOPS.has(c.op)) {
    const b = bedragWaarde(c.value);
    if (!b) return null;
    const uit = Boolean(c.options?.outflow);
    const binnen = Boolean(c.options?.inflow);
    return (t) => {
      let v = t.amount;
      if (uit) {
        if (v > 0) return false;
        v = -v;
      } else if (binnen && v < 0) return false;
      if ('van' in b) return v >= b.van && v <= b.tot;
      const n = b.een;
      if (c.op === 'gt') return v > n;
      if (c.op === 'gte') return v >= n;
      if (c.op === 'lt') return v < n;
      if (c.op === 'lte') return v <= n;
      if (c.op === 'isapprox') {
        const marge = Math.round(Math.abs(n) * 0.075);
        return v >= n - marge && v <= n + marge;
      }
      return v === n;
    };
  }
  return null;
}

/** De regel als functie op een transactie; `null` als de app een voorwaarde niet kan beoordelen. */
export function regelToets(r: RuweRegel): ((t: Transaction) => boolean) | null {
  if (r.conditions.length === 0) return null;
  const toetsen = r.conditions.map(toetsVoor);
  if (toetsen.some((x) => x === null)) return null;
  const lijst = toetsen as Array<(t: Transaction) => boolean>;
  return r.conditionsOp === 'or' ? (t) => lijst.some((f) => f(t)) : (t) => lijst.every((f) => f(t));
}

/** De categorie die de regel zet, als dat haar enige actie is. */
export function regelCategorie(r: RuweRegel): string | null {
  const [a, ...rest] = r.actions;
  return a && rest.length === 0 && a.op === 'set' && a.field === 'category' && typeof a.value === 'string'
    ? a.value
    : null;
}

/**
 * De tekstvoorwaarde die je in de app kunt bewerken: de regel zet alleen een
 * categorie, en heeft precies één voorwaarde op de omschrijving of notitie
 * (plus eventueel bedragvoorwaarden, die blijven zoals ze zijn).
 */
export function bewerkbareVoorwaarde(
  r: RuweRegel,
): { index: number; veld: 'imported_payee' | 'notes'; op: 'contains' | 'matches'; waarde: string } | null {
  if (regelCategorie(r) === null || r.conditionsOp !== 'and') return null;
  const tekst = r.conditions.map((c, index) => ({ c, index })).filter(({ c }) => TEKSTVELDEN.has(c.field));
  const overig = r.conditions.filter((c) => !TEKSTVELDEN.has(c.field));
  if (tekst.length !== 1 || overig.some((c) => c.field !== 'amount')) return null;
  const [eerste] = tekst;
  if (!eerste) return null;
  const { c, index } = eerste;
  if ((c.op !== 'contains' && c.op !== 'matches') || typeof c.value !== 'string') return null;
  return { index, veld: c.field as 'imported_payee' | 'notes', op: c.op, waarde: c.value };
}

const VELDNAAM: Record<string, string> = { imported_payee: 'Omschrijving', notes: 'Notitie', amount: 'Bedrag' };
const OPNAAM: Record<string, string> = {
  contains: 'bevat',
  matches: 'past bij',
  is: 'is',
  isNot: 'is niet',
  doesNotContain: 'bevat niet',
  gt: 'groter dan',
  gte: 'minstens',
  lt: 'kleiner dan',
  lte: 'hoogstens',
  isbetween: 'tussen',
  isapprox: 'ongeveer',
};
const euro = (centen: number) =>
  `€ ${new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(centen / 100)}`;

/** De voorwaarden in gewone woorden: `Omschrijving past bij "albert heijn" en bedrag (uitgave) groter dan € 50,00`. */
export function beschrijf(r: RuweRegel): string {
  const delen = r.conditions.map((c) => {
    const veld = VELDNAAM[c.field] ?? c.field;
    const op = OPNAAM[c.op] ?? c.op;
    if (c.field === 'amount') {
      const b = bedragWaarde(c.value);
      const richting = c.options?.outflow ? ' (uitgave)' : c.options?.inflow ? ' (inkomst)' : '';
      const waarde = !b ? '?' : 'van' in b ? `${euro(b.van)} en ${euro(b.tot)}` : euro(b.een);
      return `${veld}${richting} ${op} ${waarde}`;
    }
    return `${veld} ${op} "${typeof c.value === 'string' ? c.value : JSON.stringify(c.value)}"`;
  });
  const zin = delen.join(r.conditionsOp === 'or' ? ' of ' : ' en ');
  return zin.charAt(0).toUpperCase() + zin.slice(1).replace(/ (Omschrijving|Notitie|Bedrag)/g, (m) => m.toLowerCase());
}

/** Wat de regel raakt onder de transacties die een categorie kunnen krijgen (nieuwste eerst). */
export function geraakt(boek: Boek, toets: (t: Transaction) => boolean): Transaction[] {
  return boek.tx
    .filter((t) => boek.kanIndelen(t) && toets(t))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.sort_order ?? 0) - (a.sort_order ?? 0));
}
