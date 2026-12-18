/** Een waarde die er volgens de opzet moet zijn: ontbreekt ze, dan is dat een fout in de code en geen 0. */
export function vereist<T>(waarde: T | undefined | null, wat: string): T {
  if (waarde === undefined || waarde === null) throw new Error(`Interne fout: ${wat} ontbreekt`);
  return waarde;
}

export function som(getallen: Iterable<number>): number {
  let totaal = 0;
  for (const g of getallen) totaal += g;
  return totaal;
}

/** Math.round zonder -0. */
export function rond(getal: number): number {
  const r = Math.round(getal);
  return r === 0 ? 0 : r;
}
