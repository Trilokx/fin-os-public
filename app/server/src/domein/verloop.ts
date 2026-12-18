/**
 * Het verloop van een saldo per dag, uit de mutaties per dag. Eén plek voor
 * geld op rekeningen, nettovermogen en het saldo van één rekening: de
 * periodekeuze en de "niet eerder dan bekend"-regel zijn overal gelijk.
 */
import type { IsoDatum, Periode, PeriodeSleutel, SaldoPunt, Verloop } from '@finos/shared';
import type { Boek } from './boek';
import { dagenTussen, dagenVerschil, plusMaandenDatum } from './datum';
import { vereist } from './hulp';

const PERIODEN: ReadonlyArray<readonly [PeriodeSleutel, number]> = [
  ['1M', 1],
  ['3M', 3],
  ['6M', 6],
  ['1J', 12],
];
/** Ruim boven twaalf maanden, zodat de periode "1J" er altijd in past. */
const MAX_PUNTEN = 400;

/**
 * Saldo per dag van `vanaf` (of, zonder `vanaf`, van de eerste mutatie) tot en
 * met vandaag. Mutaties van vóór `vanaf` tellen wel mee in het saldo, ze
 * krijgen alleen geen eigen punt. `null` zonder mutaties of als er vanaf
 * `vanaf` niets te tonen is.
 */
export function bouwVerloop(
  mutaties: ReadonlyMap<IsoDatum, number>,
  vandaag: IsoDatum,
  vanaf: IsoDatum | null = null,
): Verloop | null {
  let eerste: IsoDatum | null = null;
  for (const d of mutaties.keys()) if (eerste === null || d < eerste) eerste = d;
  if (eerste === null || eerste > vandaag) return null;

  const alles: SaldoPunt[] = [];
  let lopend = 0;
  for (const d of dagenTussen(eerste, vandaag)) {
    lopend += mutaties.get(d) ?? 0;
    if (vanaf === null || d >= vanaf) alles.push({ d, v: lopend });
  }
  const eerstePunt = alles[0];
  const laatste = alles.at(-1);
  if (!eerstePunt || !laatste) return null;

  const perioden = PERIODEN.map(([sleutel, maanden]): Periode => {
    const gewenst = plusMaandenDatum(vandaag, -maanden);
    const begin = gewenst < eerstePunt.d ? eerstePunt.d : gewenst;
    const stand = vereist(alles[dagenVerschil(eerstePunt.d, begin)], `saldo op ${begin}`).v;
    return { sleutel, vanaf: begin, begin: stand, eind: laatste.v, verschil: laatste.v - stand };
  });
  return { nu: laatste.v, punten: alles.slice(-MAX_PUNTEN), perioden };
}

/** Mutaties per dag van een aantal rekeningen, uit alle transacties tot en met vandaag. */
export function mutatiesVan(boek: Boek, rekeningIds: ReadonlySet<string>): Map<IsoDatum, number> {
  const perDag = new Map<IsoDatum, number>();
  for (const id of rekeningIds) {
    for (const t of boek.transactiesVan(id)) perDag.set(t.date, (perDag.get(t.date) ?? 0) + t.amount);
  }
  return perDag;
}

/**
 * Nettovermogen per dag, alleen vanaf de dag dat álle rekeningen met
 * transacties bestonden. Daarvoor ontbreken er rekeningen in de som en zou de
 * lijn een sprong laten zien die in werkelijkheid geen sprong was; liever
 * geen geschiedenis dan een verzonnen geschiedenis.
 */
export function vermogensVerloop(
  boek: Boek,
  rekeningIds: ReadonlySet<string>,
): { verloop: Verloop | null; vanaf: IsoDatum | null } {
  let vanaf: IsoDatum | null = null;
  for (const id of rekeningIds) {
    let eerste: IsoDatum | null = null;
    for (const t of boek.transactiesVan(id)) if (eerste === null || t.date < eerste) eerste = t.date;
    if (eerste !== null && (vanaf === null || eerste > vanaf)) vanaf = eerste;
  }
  if (vanaf === null) return { verloop: null, vanaf: null };
  // Eén punt zegt niets over een verloop.
  const verloop = vanaf < boek.vandaag ? bouwVerloop(mutatiesVan(boek, rekeningIds), boek.vandaag, vanaf) : null;
  return { verloop, vanaf };
}
