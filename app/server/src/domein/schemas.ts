/**
 * Terugkerende posten (schedules) in Actual bij herkende reeksen. Een post
 * boekt zelf niets (`posts_transaction: false`): de bank levert de echte
 * transactie, Actual koppelt die aan de post en kan zo vooruitkijken.
 */
import type { Reeks, Ritme } from '@finos/shared';
import type { Schedule } from './types';

/** Het ritme zoals Actual het bewaart (RecurConfig). */
export interface Herhaling {
  frequency: 'weekly' | 'monthly' | 'yearly';
  interval: number;
  start: string;
  endMode: 'never';
  skipWeekend: false;
  weekendSolveMode: 'after';
  patterns: [];
}

/** Wat we in Actual zetten, en wat we na het schrijven terug verwachten te lezen. */
export interface SchemaPlan {
  id: string;
  naam: string;
  rekeningId: string;
  betalerId: string;
  amountOp: 'isapprox' | 'isbetween';
  amount: number | { num1: number; num2: number };
  datum: Herhaling;
}

const FREQUENTIE: Record<Ritme, { frequency: Herhaling['frequency']; interval: number }> = {
  week: { frequency: 'weekly', interval: 1 },
  maand: { frequency: 'monthly', interval: 1 },
  kwartaal: { frequency: 'monthly', interval: 3 },
  jaar: { frequency: 'yearly', interval: 1 },
};

const RITME_NAAM: Record<Ritme, string> = {
  week: 'wekelijks',
  maand: 'maandelijks',
  kwartaal: 'per kwartaal',
  jaar: 'jaarlijks',
};

/** Het bedrag als bereik met teken (uitgaven negatief). */
function bereikVan(r: Pick<Reeks, 'richting' | 'bedragMin' | 'bedragMax'>): [number, number] {
  return r.richting === 'uit' ? [-r.bedragMax, -r.bedragMin] : [r.bedragMin, r.bedragMax];
}

function bereikVanSchema(s: Schedule): [number, number] | null {
  if (typeof s.amount === 'number') return [s.amount, s.amount];
  if (s.amount) return [Math.min(s.amount.num1, s.amount.num2), Math.max(s.amount.num1, s.amount.num2)];
  return null;
}

/**
 * Past deze post bij de reeks? Dezelfde rekening en tegenpartij, en een bedrag
 * dat (met 15%, minstens € 1,50 speling) overlapt. Afgeronde posten tellen niet.
 */
export function schemaPast(s: Schedule, r: Reeks): boolean {
  if (s.completed || !r.betalerId || s.account !== r.rekeningId || s.payee !== r.betalerId) return false;
  const b = bereikVanSchema(s);
  if (!b) return false;
  const [min, max] = bereikVan(r);
  const speling = Math.max(150, Math.round(r.bedrag * 0.15));
  return b[0] <= max + speling && b[1] >= min - speling;
}

/** Een naam die nog niet bestaat: de naam van de reeks, anders met het ritme, anders met een nummer. */
export function vrijeNaam(r: Pick<Reeks, 'naam' | 'ritme'>, bestaand: ReadonlySet<string>): string {
  const basis = r.naam.trim().slice(0, 80) || 'Terugkerend';
  const kandidaten = [basis, `${basis} (${RITME_NAAM[r.ritme]})`];
  for (const k of kandidaten) if (!bestaand.has(k)) return k;
  for (let i = 2; ; i++) if (!bestaand.has(`${basis} ${i}`)) return `${basis} ${i}`;
}

/** Het plan voor een post bij deze reeks: een vast bedrag als "ongeveer", anders het bereik. */
export function schemaPlan(r: Reeks, id: string, naam: string): SchemaPlan {
  if (!r.betalerId) throw new Error('Reeks zonder tegenpartij');
  const teken = r.richting === 'uit' ? -1 : 1;
  const [min, max] = bereikVan(r);
  return {
    id,
    naam,
    rekeningId: r.rekeningId,
    betalerId: r.betalerId,
    amountOp: r.vast ? 'isapprox' : 'isbetween',
    amount: r.vast ? teken * r.bedrag : { num1: min, num2: max },
    datum: {
      ...FREQUENTIE[r.ritme],
      start: r.volgende,
      endMode: 'never',
      skipWeekend: false,
      weekendSolveMode: 'after',
      patterns: [],
    },
  };
}

/** Staat de post nog precies zoals we hem maakten (rekening, tegenpartij, bedrag en naam)? */
export function zelfdeSchema(s: Schedule, p: Omit<SchemaPlan, 'datum'>): boolean {
  return (
    s.account === p.rekeningId &&
    s.payee === p.betalerId &&
    s.amountOp === p.amountOp &&
    JSON.stringify(s.amount) === JSON.stringify(p.amount) &&
    s.name === p.naam
  );
}
