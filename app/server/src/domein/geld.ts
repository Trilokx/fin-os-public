/**
 * Geld op rekeningen: betaalrekeningen, spaarpotten en creditcard samen, per
 * dag. Exact, want gebaseerd op alle transacties inclusief beginsaldi.
 */
import type { GeldOpRekeningen } from '@finos/shared';
import type { Boek } from './boek';
import { bouwVerloop, mutatiesVan } from './verloop';

export type { GeldOpRekeningen };

/** De rekeningen die samen "geld op rekeningen" vormen. */
export function geldRekeningIds(boek: Boek): Set<string> {
  const { indeling } = boek;
  const ids = new Set<string>();
  for (const naam of [...indeling.betalen, ...indeling.potten, indeling.kaart]) {
    const a = boek.rekeningVanNaam(naam);
    if (a) ids.add(a.id);
  }
  return ids;
}

/** `null` als er geen rekeningen of geen transacties zijn: dan is het saldo onbekend, niet 0. */
export function geldOpRekeningen(boek: Boek): GeldOpRekeningen | null {
  const ids = geldRekeningIds(boek);
  if (ids.size === 0) return null;
  return bouwVerloop(mutatiesVan(boek, ids), boek.vandaag);
}
