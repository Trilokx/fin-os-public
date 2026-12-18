/** Bouwstenen voor tests: een kleine, verzonnen administratie. */
import type { Account, Category, Group, Payee, Snapshot, Transaction } from '../src/domein/types';

export const rekening = (id: string, name: string, extra: Partial<Account> = {}): Account => ({
  id,
  name,
  offbudget: false,
  closed: false,
  balance_current: null,
  ...extra,
});

export const groep = (id: string, name: string): Group => ({ id, name });

export const categorie = (id: string, name: string, group_id: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  group_id,
  is_income: false,
  hidden: false,
  ...extra,
});

export const betaler = (id: string, name: string, extra: Partial<Payee> = {}): Payee => ({
  id,
  name,
  transfer_acct: null,
  ...extra,
});

let teller = 0;
export const boeking = (
  account: string,
  date: string,
  amount: number,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id: `t${++teller}`,
  account,
  date,
  amount,
  starting_balance_flag: false,
  is_parent: false,
  ...extra,
});

export const VANDAAG = '2026-09-30';

/** Een gekoppeld paar: geld van `van` naar `naar`. */
export function overboeking(van: string, naar: string, date: string, bedrag: number): [Transaction, Transaction] {
  const uit = boeking(van, date, -bedrag, { payee: `p-naar-${naar}` });
  const in_ = boeking(naar, date, bedrag, { payee: `p-naar-${van}`, transfer_id: uit.id });
  uit.transfer_id = in_.id;
  return [uit, in_];
}

/**
 * Standaardwereld: twee betaalrekeningen, creditcard, één pot, pensioen en een
 * schuld buiten budget, met inkomen, twee uitgavencategorieën en
 * vermogensopbouw.
 */
export function wereld(tx: Transaction[], extra: Partial<Snapshot> = {}): Snapshot {
  return {
    accounts: [
      rekening('hoofd', 'Hoofdrekening'),
      rekening('betaal', 'Betaalrekening'),
      rekening('kaart', 'Creditcard'),
      rekening('buffer', 'Buffer'),
      rekening('pensioen', 'Pensioen', { offbudget: true }),
      rekening('duo', 'DUO', { offbudget: true }),
    ],
    groups: [groep('g-inkomen', 'Inkomen'), groep('g-vast', 'Vast'), groep('g-verm', 'Vermogensopbouw')],
    categories: [
      categorie('c-salaris', 'Salaris', 'g-inkomen', { is_income: true }),
      categorie('c-huur', 'Huur', 'g-vast'),
      categorie('c-eten', 'Boodschappen', 'g-vast'),
      categorie('c-sparen', 'Sparen', 'g-verm'),
    ],
    payees: [
      betaler('p-naar-hoofd', '', { transfer_acct: 'hoofd' }),
      betaler('p-naar-betaal', '', { transfer_acct: 'betaal' }),
      betaler('p-naar-kaart', '', { transfer_acct: 'kaart' }),
      betaler('p-naar-buffer', '', { transfer_acct: 'buffer' }),
      betaler('p-naar-duo', '', { transfer_acct: 'duo' }),
      betaler('p-ah', 'Albert Heijn'),
    ],
    tx,
    ...extra,
  };
}
