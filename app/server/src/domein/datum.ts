/**
 * Datumrekenen op tekst (`JJJJ-MM-DD`, `JJJJ-MM`), zonder tijdzone-verrassingen:
 * alle berekeningen lopen via UTC-middernacht, en "vandaag" is altijd de
 * Amsterdamse kalenderdag.
 */
import type { IsoDatum, Maand } from '@finos/shared';

const TIJDZONE = 'Europe/Amsterdam';
const amsterdam = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIJDZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** De kalenderdag in Amsterdam op dit moment. */
export function amsterdamseDatum(nu: Date): IsoDatum {
  return amsterdam.format(nu);
}

const delen = (datum: string): [number, number, number] => {
  const [j, m, d] = datum.split('-').map(Number);
  return [j ?? 0, m ?? 1, d ?? 1];
};

export const maandVan = (datum: IsoDatum): Maand => datum.slice(0, 7);
export const dagVan = (datum: IsoDatum): number => Number(datum.slice(8, 10));

export function dagenInMaand(maand: Maand): number {
  const [j, m] = delen(maand);
  return new Date(Date.UTC(j, m, 0)).getUTCDate();
}

/** De laatste dag van een maand: `2026-02` wordt `2026-02-28`. */
export const eindeMaand = (maand: Maand): IsoDatum => `${maand}-${String(dagenInMaand(maand)).padStart(2, '0')}`;

export function plusMaanden(maand: Maand, n: number): Maand {
  const [j, m] = delen(maand);
  return new Date(Date.UTC(j, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function plusDagen(datum: IsoDatum, n: number): IsoDatum {
  const [j, m, d] = delen(datum);
  return new Date(Date.UTC(j, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Zelfde dag van de maand, `n` maanden verder; korter dan de maand duurt wordt de laatste dag. */
export function plusMaandenDatum(datum: IsoDatum, n: number): IsoDatum {
  const doel = plusMaanden(maandVan(datum), n);
  const dag = Math.min(dagVan(datum), dagenInMaand(doel));
  return `${doel}-${String(dag).padStart(2, '0')}`;
}

/** Alle dagen van `van` t/m `tot`, beide inbegrepen. */
export function* dagenTussen(van: IsoDatum, tot: IsoDatum): Generator<IsoDatum> {
  for (let d = van; d <= tot; d = plusDagen(d, 1)) yield d;
}

export function dagenVerschil(van: IsoDatum, tot: IsoDatum): number {
  const [j1, m1, d1] = delen(van);
  const [j2, m2, d2] = delen(tot);
  return Math.round((Date.UTC(j2, m2 - 1, d2) - Date.UTC(j1, m1 - 1, d1)) / 86_400_000);
}

const MAANDNAMEN = [
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
] as const;
const MAANDKORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'] as const;

/** "25 december 2026" */
export function langeDatum(datum: IsoDatum): string {
  const [j, m, d] = delen(datum);
  return `${d} ${MAANDNAMEN[m - 1] ?? ''} ${j}`;
}

/** "29 sep" */
export function korteDatum(datum: IsoDatum): string {
  const [, m, d] = delen(datum);
  return `${d} ${MAANDKORT[m - 1] ?? ''}`;
}
