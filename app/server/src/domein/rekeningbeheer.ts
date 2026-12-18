import { HttpFout } from '../fout';
import type { Boek } from './boek';
import type { Account, Transaction } from './types';

export function vasteNaam(boek: Boek, naam: string): boolean {
  const i = boek.indeling;
  return i.betalen.includes(naam) || i.potten.includes(naam) || i.kaart === naam || i.verborgen.has(naam);
}

export function rekeningBeheer(boek: Boek, a: Account) {
  const handmatig = !a.closed && !a.gekoppeld && a.balance_current === null;
  return {
    naam: handmatig && !vasteNaam(boek, a.name),
    stand: handmatig && a.offbudget,
    sluiten:
      handmatig && boek.saldo(a.id) === 0 && !boek.snapshot.tx.some((t) => t.account === a.id && t.date > boek.vandaag),
  };
}

export function vereisRekening(boek: Boek, id: string, actie: 'naam' | 'stand' | 'sluiten'): Account {
  const a = boek.rekening(id);
  if (!a) throw new HttpFout(404, 'Deze rekening bestaat niet.');
  if (!rekeningBeheer(boek, a)[actie]) {
    const reden = a.closed
      ? 'Deze rekening is al gesloten.'
      : a.gekoppeld || a.balance_current !== null
        ? 'Beheer een gekoppelde rekening bij de bank of in Actual.'
        : actie === 'naam'
          ? 'Deze naam bepaalt de vaste indeling. Naam wijzigen kan vanaf Instellingen.'
          : actie === 'stand'
            ? 'Een stand bijwerken kan alleen op een handmatige rekening buiten budget.'
            : 'Sluiten kan alleen bij saldo nul, zonder toekomstige boekingen.';
    throw new HttpFout(409, reden);
  }
  return a;
}

export function vereisNaam(boek: Boek, naam: string, id?: string): void {
  if (
    vasteNaam(boek, naam) ||
    boek.rekeningen.some((a) => a.id !== id && a.name.toLocaleLowerCase('nl') === naam.toLocaleLowerCase('nl'))
  ) {
    throw new HttpFout(409, 'Deze rekeningnaam bestaat al of hoort bij de vaste indeling.');
  }
}

/** Een correctie mag alleen verdwijnen zolang alle gelezen velden exact zijn gebleven. */
export function zelfdeBoeking(a: Transaction, b: Transaction): boolean {
  const velden = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Transaction>;
  return [...velden].every(
    (veld) => (veld === 'sort_order' && b.sort_order === undefined) || (a[veld] ?? null) === (b[veld] ?? null),
  );
}

export function zelfdeRekening(a: Account, b: Account): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.offbudget === b.offbudget &&
    a.closed === b.closed &&
    Boolean(a.gekoppeld) === Boolean(b.gekoppeld) &&
    a.balance_current === b.balance_current
  );
}
