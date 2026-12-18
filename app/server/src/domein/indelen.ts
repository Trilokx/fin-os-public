/**
 * Een categorie op transacties zetten: eerst kijken of het mag en wat er
 * verandert, dan pas schrijven. Dit is het "kijken"; het schrijven zelf staat
 * in `schrijven.ts`.
 */
import { HttpFout } from '../fout';
import type { Boek } from './boek';
import type { Transaction } from './types';

/** Eén transactie die echt verandert: wat de categorie was en wat ze wordt. */
export interface Wijziging {
  t: Transaction;
  voor: string | null;
  na: string | null;
}

export interface Plan {
  wijzigingen: Wijziging[];
  /** Hadden de gevraagde categorie al: die raken we niet aan. */
  ongewijzigd: number;
}

/** Waarom een transactie geen categorie kan krijgen, in woorden voor de gebruiker. */
function weigering(boek: Boek, id: string, t: Transaction | undefined): string {
  if (t) {
    if (boek.isOverboeking(t)) return 'Een overboeking tussen eigen rekeningen heeft geen categorie.';
    if (t.starting_balance_flag) return 'Een beginsaldo heeft geen categorie.';
    if (boek.rekening(t.account)?.offbudget) return 'Een rekening buiten budget heeft geen categorieën.';
  }
  const ruw = boek.snapshot.tx.find((x) => x.id === id);
  if (ruw?.is_parent) return 'Een gesplitste transactie deel je per onderdeel in.';
  return 'Deze transactie bestaat niet (meer) of kan geen categorie krijgen.';
}

/**
 * Wat er verandert als deze transacties de categorie krijgen. Weigert alles
 * als er ook maar één transactie bij zit die geen categorie kan krijgen: liever
 * niets dan half.
 */
export function planCategorisering(boek: Boek, ids: readonly string[], categorie: string | null): Plan {
  if (categorie !== null && !boek.categorie(categorie)) throw new HttpFout(400, 'Onbekende categorie');
  const perId = new Map(boek.tx.map((t) => [t.id, t]));
  const plan: Plan = { wijzigingen: [], ongewijzigd: 0 };
  for (const id of ids) {
    const t = perId.get(id);
    if (!t || !boek.kanIndelen(t)) {
      const bestaat = t !== undefined || boek.snapshot.tx.some((x) => x.id === id);
      throw new HttpFout(bestaat ? 409 : 404, weigering(boek, id, t));
    }
    const voor = boek.categorie(t.category)?.id ?? null;
    if (voor === categorie) plan.ongewijzigd++;
    else plan.wijzigingen.push({ t, voor, na: categorie });
  }
  return plan;
}
