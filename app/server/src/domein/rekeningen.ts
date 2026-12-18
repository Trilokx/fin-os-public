/**
 * Rekeningen, saldi en nettovermogen.
 *
 * Nettovermogen = som van alle saldi van de getoonde rekeningen = bezit min
 * schuld. Een rekening die niet in de indeling staat telt gewoon mee (onder
 * "overig") en komt als melding terug: liever zichtbaar dan stil weggelaten.
 */
import type { Deel } from '@finos/shared';
import type { Boek } from './boek';
import type { Account } from './types';

export type GroepSleutel = 'betalen' | 'sparen' | 'beleggen' | 'schulden' | 'overig';

export interface Rekening {
  id: string;
  naam: string;
  groep: GroepSleutel;
  saldo: number;
}

export interface Vermogen {
  rekeningen: Rekening[];
  bezit: number;
  schuld: number;
  netto: number;
  /** Open rekeningen binnen budget die niet in de indeling staan. */
  nietIngedeeld: string[];
}

export function bepaalVermogen(boek: Boek): Vermogen {
  const { indeling } = boek;
  const rekeningen: Rekening[] = [];
  const gebruikt = new Set<string>();
  const nietIngedeeld: string[] = [];

  const voegToe = (a: Account, groep: GroepSleutel) => {
    rekeningen.push({ id: a.id, naam: a.name, groep, saldo: boek.saldo(a.id) });
    gebruikt.add(a.id);
  };

  for (const naam of indeling.betalen) {
    const a = boek.rekeningVanNaam(naam);
    if (a && !a.closed) voegToe(a, 'betalen');
  }
  for (const naam of indeling.potten) {
    const a = boek.rekeningVanNaam(naam);
    if (a && !a.closed) voegToe(a, 'sparen');
  }
  const kaart = boek.rekeningVanNaam(indeling.kaart);
  if (kaart && !kaart.closed) voegToe(kaart, 'schulden');

  for (const a of boek.rekeningen) {
    if (gebruikt.has(a.id) || a.closed || indeling.verborgen.has(a.name)) continue;
    if (a.offbudget) {
      voegToe(a, boek.saldo(a.id) >= 0 ? 'beleggen' : 'schulden');
    } else {
      voegToe(a, 'overig');
      nietIngedeeld.push(a.name);
    }
  }

  let bezit = 0;
  let schuld = 0;
  for (const r of rekeningen) {
    if (r.saldo > 0) bezit += r.saldo;
    else if (r.saldo < 0) schuld -= r.saldo;
  }
  return { rekeningen, bezit, schuld, netto: bezit - schuld, nietIngedeeld };
}

export interface DelenOpties {
  /** Delen kleiner dan dit aandeel van het totaal gaan op in "Overig". */
  minAandeel: number;
  /** Maximaal aantal delen, "Overig" meegeteld. */
  maxDelen: number;
}

/**
 * Sorteert delen van groot naar klein en voegt kleine delen samen tot
 * "Overig", zodat de som van de delen altijd het totaal is.
 */
export function groepeerDelen(
  delen: readonly Deel[],
  { minAandeel, maxDelen }: DelenOpties = { minAandeel: 0.01, maxDelen: 5 },
): Deel[] {
  const positief = delen.filter((d) => d.waarde > 0);
  const totaal = positief.reduce((som, d) => som + d.waarde, 0);
  if (totaal === 0) return [];

  const gesorteerd = [...positief].sort((a, b) => b.waarde - a.waarde || a.naam.localeCompare(b.naam, 'nl'));
  const past = gesorteerd.length <= maxDelen ? gesorteerd.length : maxDelen - 1;
  const houden: Deel[] = [];
  let rest = 0;
  gesorteerd.forEach((d, i) => {
    const klein = d.waarde / totaal < minAandeel;
    if (i < past && !klein && d.sleutel !== 'overig') houden.push(d);
    else rest += d.waarde;
  });
  return rest > 0 ? [...houden, { sleutel: 'overig', naam: 'Overig', waarde: rest }] : houden;
}

export const GROEPSNAAM: Record<GroepSleutel, string> = {
  betalen: 'Betalen',
  sparen: 'Sparen',
  beleggen: 'Beleggen',
  schulden: 'Leningen & kaarten',
  overig: 'Overig',
};

/** Samenstelling van het bezit (per soort rekening) en van de schuld (per rekening). */
export function vermogenDelen(v: Vermogen): { bezitDelen: Deel[]; schuldDelen: Deel[] } {
  const bezit = new Map<string, number>();
  for (const r of v.rekeningen) {
    if (r.saldo <= 0) continue;
    // Positief saldo op een lening- of kaartrekening telt bij "overig".
    const sleutel = r.groep === 'schulden' ? 'overig' : r.groep;
    bezit.set(sleutel, (bezit.get(sleutel) ?? 0) + r.saldo);
  }
  const bezitDelen = groepeerDelen(
    [...bezit].map(([sleutel, waarde]) => ({ sleutel, naam: GROEPSNAAM[sleutel as GroepSleutel], waarde })),
  );
  const schuldDelen = groepeerDelen(
    v.rekeningen.filter((r) => r.saldo < 0).map((r) => ({ sleutel: r.id, naam: r.naam, waarde: -r.saldo })),
  );
  return { bezitDelen, schuldDelen };
}
