/**
 * De gegevens uit Actual die de server gebruikt: alleen de velden die we
 * lezen. Alles wat binnenkomt gaat door deze schema's, zodat een verandering
 * in Actual (ander veldtype, ontbrekend veld) meteen als fout zichtbaar wordt
 * in plaats van als een stil verkeerd getal.
 */
import { IsoDatumSchema } from '@finos/shared';
import { z } from 'zod';

/** Actual levert vlaggen als boolean of als 0/1. */
const vlag = z.union([z.boolean(), z.number(), z.null(), z.undefined()]).transform((v) => Boolean(v));

export const AccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  offbudget: vlag,
  closed: vlag,
  /** Raw Actual koppelingvelden: de publieke getAccounts API laat deze weg. */
  gekoppeld: z.boolean().optional(),
  /**
   * Het saldo dat de bank meldde bij de laatste sync, in centen; `null` voor
   * rekeningen zonder bankkoppeling. Actual bewaart dit bij elke sync.
   */
  balance_current: z
    .number()
    .int()
    .nullish()
    .transform((v) => v ?? null),
});
export type Account = z.infer<typeof AccountSchema>;

export const CategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  group_id: z.string(),
  is_income: vlag,
  hidden: vlag,
});
export type Category = z.infer<typeof CategorySchema>;

export const GroupSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type Group = z.infer<typeof GroupSchema>;

export const PayeeSchema = z.object({
  id: z.string(),
  name: z
    .string()
    .nullish()
    .transform((v) => v ?? ''),
  transfer_acct: z.string().nullish(),
});
export type Payee = z.infer<typeof PayeeSchema>;

export const TransactionSchema = z.object({
  id: z.string(),
  account: z.string(),
  date: IsoDatumSchema,
  /** Hele centen; negatief is geld dat eruit gaat. */
  amount: z.number().int(),
  payee: z.string().nullish(),
  category: z.string().nullish(),
  transfer_id: z.string().nullish(),
  starting_balance_flag: vlag,
  is_parent: vlag,
  /** Bij een deel van een splitsing: de ouderregel. */
  parent_id: z.string().nullish(),
  imported_payee: z.string().nullish(),
  /** Het kenmerk van de bron (bank-sync of import); Actual ontdubbelt erop. */
  imported_id: z.string().nullish(),
  notes: z.string().nullish(),
  sort_order: z.number().nullish(),
  cleared: z.boolean().optional(),
  reconciled: z.boolean().optional(),
});
export type Transaction = z.infer<typeof TransactionSchema>;

/** Eén categorie in één budgetmaand, zoals Actual hem geeft. */
export const BudgetRegelSchema = z.object({
  categorie: z.string(),
  begroot: z.number().int(),
  /** Actual's eigen optelling; de app rekent besteed zelf uit de transacties (zelfde regels als overal). */
  besteed: z.number().int(),
  saldo: z.number().int(),
});
export type BudgetRegel = z.infer<typeof BudgetRegelSchema>;

export const BudgetRuwSchema = z.object({
  soort: z.enum(['envelope', 'tracking']),
  maanden: z.array(z.object({ maand: z.string().regex(/^\d{4}-\d{2}$/), regels: z.array(BudgetRegelSchema) })),
});
export type BudgetRuw = z.infer<typeof BudgetRuwSchema>;

/** Een terugkerende post (schedule) zoals de API van Actual hem geeft; alleen wat we lezen. */
export const ScheduleSchema = z.object({
  id: z.string(),
  name: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  next_date: IsoDatumSchema.nullish().transform((v) => v ?? null),
  completed: vlag,
  posts_transaction: vlag,
  payee: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  account: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  /** Hele centen, of een bereik bij `isbetween`. */
  amount: z
    .union([z.number(), z.object({ num1: z.number(), num2: z.number() })])
    .nullish()
    .transform((v) => v ?? null),
  amountOp: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  /** Het ritme (RecurConfig) of één datum. */
  date: z.unknown(),
});
export type Schedule = z.infer<typeof ScheduleSchema>;

export const SnapshotSchema = z.object({
  accounts: z.array(AccountSchema),
  categories: z.array(CategorySchema),
  groups: z.array(GroupSchema),
  payees: z.array(PayeeSchema),
  tx: z.array(TransactionSchema),
  /** Het budget per maand; optioneel, zodat een bron zonder budget (en oude tests) geldig blijft. */
  budget: BudgetRuwSchema.optional(),
  /** Terugkerende posten; optioneel om dezelfde reden. */
  schedules: z.array(ScheduleSchema).optional(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;
