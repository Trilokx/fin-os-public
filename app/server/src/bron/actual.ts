/**
 * Live verbinding met Actual via de officiële API (`@actual-app/api`).
 *
 * Schrijven gaat via `client.send('transactions-batch-update')` en wordt
 * afgewacht; `api.updateTransaction` doet dat niet: dan zijn wijzigingen nog
 * niet weggeschreven als de controle achteraf ze opnieuw leest.
 *
 * Naast de echte administratie (via de server) kan de bron ook een
 * losgekoppelde kopie openen, zonder server: daarmee proeven we nieuwe
 * schrijfacties uit voordat ze op de echte administratie mogen
 * (`app/server/scripts/schrijfproef.ts`).
 */
import { z } from 'zod';
import type { Stap } from '../domein/categorieomzetting';
import { alsEenvoudig, type RuweRegel, RuweRegelSchema } from '../domein/regelmodel';
import type { RegelInfo } from '../domein/regels';
import type { SchemaPlan } from '../domein/schemas';
import { type Snapshot, SnapshotSchema, type Transaction } from '../domein/types';
import type {
  ActualBron,
  BoekingVelden,
  BudgetBedrag,
  CategorieWijziging,
  ImportBoeking,
  ImportUitkomst,
  NotitieWijziging,
} from './index';

export interface ServerOpties {
  serverURL: string;
  sessionToken: string;
  dataDir: string;
  budgetId: string;
  wachtwoord?: string | undefined;
}

/** Een losgekoppelde kopie: een map met het budget, zonder verbinding met een server. */
export interface KopieOpties {
  kopie: { dataDir: string; map: string };
}

export type ActualOpties = ServerOpties | KopieOpties;

const isKopie = (o: ActualOpties): o is KopieOpties => 'kopie' in o;

type Api = typeof import('@actual-app/api');
interface Client {
  send(naam: string, args: unknown): Promise<unknown>;
  db: { all(sql: string, params: unknown[]): Promise<unknown[]> };
}

export class LiveActual implements ActualBron {
  private api: Api | undefined;
  private client: Client | undefined;

  constructor(private readonly opties: ActualOpties) {}

  async verbind(): Promise<void> {
    // Pas hier laden: de API is zwaar en tests hebben haar niet nodig.
    const module = await import('@actual-app/api');
    const api = ((module as { default?: Api }).default ?? module) as Api;
    if (isKopie(this.opties)) {
      const { dataDir, map } = this.opties.kopie;
      this.client = (await api.init({ dataDir })) as unknown as Client;
      await api.loadBudget(map);
    } else {
      const { serverURL, sessionToken, dataDir, budgetId, wachtwoord } = this.opties;
      this.client = (await api.init({ serverURL, dataDir, sessionToken })) as unknown as Client;
      await api.downloadBudget(budgetId, wachtwoord ? { password: wachtwoord } : undefined);
    }
    this.api = api;
  }

  /** Synchroniseren met de server; een losgekoppelde kopie heeft er geen. */
  private async synchroniseer(api: Api): Promise<void> {
    if (!isKopie(this.opties)) await api.sync();
  }

  async laad(): Promise<Snapshot> {
    const api = this.vereistApi();
    await this.synchroniseer(api);
    const [accounts, categories, groups, payees, schedules] = await Promise.all([
      this.vereistClient().send('accounts-get', {}) as Promise<Array<Record<string, unknown> & { id: string }>>,
      api.getCategories(),
      api.getCategoryGroups(),
      api.getPayees(),
      api.getSchedules(),
    ]);
    const tx: unknown[] = [];
    for (const a of accounts) {
      for (const t of await api.getTransactions(a.id, '1900-01-01', '2100-12-31')) {
        tx.push(t);
        for (const kind of (t as { subtransactions?: unknown[] }).subtransactions ?? []) tx.push(kind);
      }
    }
    // Het budget: per maand begroot, besteed en saldo per categorie (ongeveer 2 ms per maand).
    const voorkeuren = await api.getPreferences();
    const budgetMaanden = [];
    for (const maand of await api.getBudgetMonths()) {
      const b = await api.getBudgetMonth(maand);
      budgetMaanden.push({
        maand,
        regels: b.categoryGroups.flatMap((g) =>
          (g.categories ?? []).map((c) => ({
            categorie: c.id,
            begroot: c.budgeted ?? 0,
            besteed: c.spent ?? 0,
            saldo: c.balance ?? 0,
          })),
        ),
      });
    }
    const resultaat = SnapshotSchema.safeParse({
      budget: {
        soort: (voorkeuren as { budgetType?: string }).budgetType === 'tracking' ? 'tracking' : 'envelope',
        maanden: budgetMaanden,
      },
      accounts: accounts.map((a) => ({
        ...a,
        gekoppeld: Boolean(a.account_id || a.bank || a.account_sync_source || a.balance_current != null),
      })),
      categories,
      groups,
      payees,
      tx,
      schedules,
    });
    if (!resultaat.success) {
      const eerste = resultaat.error.issues[0];
      throw new Error(
        `Actual leverde onverwachte gegevens (${eerste?.path.join('.') ?? '?'}: ${eerste?.message ?? '?'})`,
      );
    }
    return resultaat.data;
  }

  zetCategorie(id: string, categorie: string | null): Promise<void> {
    return this.zetCategorieen([{ id, categorie }]);
  }

  async zetCategorieen(wijzigingen: readonly CategorieWijziging[]): Promise<void> {
    if (wijzigingen.length === 0) return;
    const api = this.vereistApi();
    const client = this.client;
    if (!client) throw new Error('Geen verbinding met Actual');
    // Eén batch: alles of niets, en `runTransfers: false` laat de overboekingslogica met rust.
    await client.send('transactions-batch-update', {
      updated: wijzigingen.map((w) => ({ id: w.id, category: w.categorie })),
      runTransfers: false,
    });
    await this.synchroniseer(api);
  }

  async zetNotities(wijzigingen: readonly NotitieWijziging[]): Promise<void> {
    if (wijzigingen.length === 0) return;
    const api = this.vereistApi();
    const client = this.client;
    if (!client) throw new Error('Geen verbinding met Actual');
    // Zelfde weg als categorieën: één batch, afgewacht, zonder overboekingslogica.
    await client.send('transactions-batch-update', {
      updated: wijzigingen.map((w) => ({ id: w.id, notes: w.notitie })),
      runTransfers: false,
    });
    await this.synchroniseer(api);
  }

  async regels(): Promise<RegelInfo[]> {
    return (await this.alleRegels()).flatMap((r) => alsEenvoudig(r) ?? []);
  }

  async maakRegel(tekst: string, categorieId: string, id?: string): Promise<string> {
    const api = this.vereistApi();
    const regel = await api.createRule({
      ...(id ? { id } : {}),
      stage: null,
      conditionsOp: 'and',
      conditions: [{ field: 'imported_payee', op: 'contains', value: tekst }],
      actions: [{ op: 'set', field: 'category', value: categorieId }],
    } as Parameters<Api['createRule']>[0]);
    await this.synchroniseer(api);
    return (regel as { id: string }).id;
  }

  async verwijderRegel(id: string): Promise<void> {
    const api = this.vereistApi();
    await api.deleteRule(id);
    await this.synchroniseer(api);
  }

  async alleRegels(): Promise<RuweRegel[]> {
    const api = this.vereistApi();
    return z.array(RuweRegelSchema).parse(await api.getRules());
  }

  async zetRegel(regel: RuweRegel): Promise<void> {
    const api = this.vereistApi();
    await api.updateRule(regel as unknown as Parameters<Api['updateRule']>[0]);
    await this.synchroniseer(api);
  }

  async herstelRegel(regel: RuweRegel): Promise<string> {
    const api = this.vereistApi();
    const { id: _oud, ...inhoud } = regel;
    const gemaakt = await api.createRule(inhoud as unknown as Parameters<Api['createRule']>[0]);
    await this.synchroniseer(api);
    return (gemaakt as { id: string }).id;
  }

  async maakRekening(naam: string, buitenBudget: boolean): Promise<string> {
    const api = this.vereistApi();
    const id = await api.createAccount({ name: naam, offbudget: buitenBudget, closed: false }, 0);
    // Het id moet eerst duurzaam in het app-log komen, vóór sync of een beginsaldoboeking kan falen.
    return id;
  }

  async wijzigRekening(id: string, velden: { name?: string; closed?: boolean }): Promise<void> {
    const api = this.vereistApi();
    // closeAccount verwijdert lege rekeningen en ontkoppelt banken. Hier alleen de gesloten-vlag wijzigen.
    await api.updateAccount(id, velden);
    await this.synchroniseer(api);
  }

  async verwijderRekening(id: string): Promise<void> {
    const api = this.vereistApi();
    const rekeningen = (await this.vereistClient().send('accounts-get', {})) as Array<Record<string, unknown>>;
    const account = rekeningen.find((a) => a.id === id);
    if (
      !account ||
      account.account_id ||
      account.bank ||
      account.account_sync_source ||
      account.balance_current != null
    )
      throw new Error('Geen lege handmatige rekening om terug te draaien');
    if ((await api.getTransactions(id, '1900-01-01', '2100-12-31')).length > 0)
      throw new Error('Rekening bevat intussen boekingen');
    // getPayees vervangt de naam van transfer-betalers door de rekeningnaam; lees alleen deze eigen rij onbewerkt.
    const payees = z
      .array(z.object({ id: z.string(), name: z.string(), transfer_acct: z.string() }))
      .parse(
        await this.vereistClient().db.all(
          'SELECT id, name, transfer_acct FROM payees WHERE tombstone = 0 AND transfer_acct = ?',
          [id],
        ),
      );
    if (payees.length !== 1 || payees[0]?.name !== '')
      throw new Error('De automatische transfer-betaler is intussen gewijzigd');
    const references = z
      .object({ data: z.array(z.object({ id: z.string() })) })
      .parse(await api.runQuery(api.q('transactions').filter({ payee: payees[0].id }).select('id')));
    if (references.data.length > 0) throw new Error('Andere boekingen verwijzen naar deze rekening');
    const [regels, afspraken] = await Promise.all([api.getRules(), api.getSchedules()]);
    const verwijzingen = [id, ...payees.map((p) => p.id)].map((ref) => JSON.stringify(ref));
    if ([regels, afspraken].some((items) => verwijzingen.some((ref) => JSON.stringify(items).includes(ref)))) {
      throw new Error('Een regel of terugkerende afspraak verwijst naar deze rekening');
    }
    // closeAccount verwijdert een lege rekening; deleteAccount gebruikt forced=true en zou nieuwe boekingen wissen.
    await api.closeAccount(id);
    if ((await api.getAccounts()).some((a) => a.id === id)) throw new Error('Actual heeft de rekening niet verwijderd');
    for (const p of payees) {
      // deletePayee weigert transfer-betalers; alleen deze eigen, lege en nergens gebruikte rij ontkoppelen.
      // Het officiële handler accepteert null; zijn TypeScript-signature noemt alleen string.
      await this.vereistClient().send('api/payee-update', { id: p.id, fields: { transfer_acct: null } });
      await api.deletePayee(p.id);
    }
    await this.synchroniseer(api);
  }

  async voegBoeking(boeking: Transaction): Promise<void> {
    await this.vereistClient().send('transactions-batch-update', { added: [boeking], runTransfers: false });
    await this.synchroniseer(this.vereistApi());
  }

  async importeer(rekeningId: string, boekingen: readonly ImportBoeking[], proef: boolean): Promise<ImportUitkomst> {
    const api = this.vereistApi();
    const r = (await api.importTransactions(
      rekeningId,
      boekingen.map((b) => ({ ...b, account: rekeningId, cleared: true })),
      { dryRun: proef, defaultCleared: true },
    )) as unknown as {
      added: string[];
      updated: string[];
      updatedPreview: Array<{ transaction: { imported_id?: string }; existing?: { id: string }; ignored?: boolean }>;
      errors: Array<{ message: string }>;
    };
    if (!proef) await this.synchroniseer(api);
    const gekoppeld = r.updatedPreview.flatMap((p) =>
      p.existing ? [{ id: p.existing.id, importedId: p.transaction.imported_id ?? '' }] : [],
    );
    return {
      toegevoegd: r.added,
      gekoppeld,
      aanwezig: r.updatedPreview.filter((p) => p.ignored).length,
      fouten: r.errors.map((e) => e.message),
    };
  }

  async zetCategorieenOm(stappen: readonly Stap[]): Promise<Record<string, string>> {
    const api = this.vereistApi();
    const groepen: Record<string, string> = {};
    const groep = (id: string) => groepen[id] ?? id;
    for (const s of stappen) {
      if (s.soort === 'groep-hernoemen') await api.updateCategoryGroup(s.id, { name: s.naar });
      else if (s.soort === 'groep-maken')
        groepen[s.sleutel] = await api.createCategoryGroup({ name: s.naam, is_income: false } as Parameters<
          Api['createCategoryGroup']
        >[0]);
      else if (s.soort === 'samenvoegen') await api.deleteCategory(s.id, s.naarId);
      else if (s.soort === 'categorie-tijdelijk') await api.updateCategory(s.id, { name: s.naam });
      else if (s.soort === 'categorie-zetten')
        await api.updateCategory(s.id, { name: s.naam, group_id: groep(s.groep) });
      else if (s.soort === 'regel-omzetten') {
        const regel = (await this.alleRegels()).find((r) => r.id === s.id);
        if (!regel) throw new Error(`Regel ${s.id} niet gevonden`);
        await api.updateRule({
          ...regel,
          actions: regel.actions.map((a) =>
            a.op === 'set' && a.field === 'category' && a.value === s.van ? { ...a, value: s.naar } : a,
          ),
        } as unknown as Parameters<Api['updateRule']>[0]);
      } else if (s.soort === 'groep-verwijderen') await api.deleteCategoryGroup(s.id);
    }
    await this.synchroniseer(api);
    return groepen;
  }

  async zetVelden(velden: readonly BoekingVelden[]): Promise<void> {
    await this.vereistClient().send('transactions-batch-update', { updated: velden, runTransfers: false });
    await this.synchroniseer(this.vereistApi());
  }

  async verwijderBoeking(id: string): Promise<void> {
    await this.vereistClient().send('transactions-batch-update', { deleted: [{ id }], runTransfers: false });
    await this.synchroniseer(this.vereistApi());
  }

  async maakSchema(plan: SchemaPlan): Promise<string> {
    // Via de interne handler: alleen die neemt een vooraf gekozen id aan (dan staat het id al in het log).
    const id = await this.vereistClient().send('schedule/create', {
      schedule: { id: plan.id, name: plan.naam, posts_transaction: false },
      conditions: [
        { op: 'is', field: 'payee', value: plan.betalerId },
        { op: 'is', field: 'account', value: plan.rekeningId },
        { op: 'isapprox', field: 'date', value: plan.datum },
        { op: plan.amountOp, field: 'amount', value: plan.amount },
      ],
    });
    await this.synchroniseer(this.vereistApi());
    return String(id);
  }

  async maakCategorie(
    naam: string,
    groep: { id: string } | { nieuw: string },
  ): Promise<{ categorieId: string; groepId: string }> {
    const api = this.vereistApi();
    const groepId =
      'id' in groep
        ? groep.id
        : await api.createCategoryGroup({ name: groep.nieuw, is_income: false } as Parameters<
            Api['createCategoryGroup']
          >[0]);
    const categorieId = await api.createCategory({ name: naam, group_id: groepId, is_income: false } as Parameters<
      Api['createCategory']
    >[0]);
    await this.synchroniseer(api);
    return { categorieId, groepId };
  }

  async verbergCategorie(categorieId: string, verborgen: boolean): Promise<void> {
    const api = this.vereistApi();
    await api.updateCategory(categorieId, { hidden: verborgen } as Parameters<Api['updateCategory']>[1]);
    await this.synchroniseer(api);
  }

  async verwijderCategorie(categorieId: string, groepId: string | null): Promise<void> {
    const api = this.vereistApi();
    await api.deleteCategory(categorieId);
    if (groepId) await api.deleteCategoryGroup(groepId);
    await this.synchroniseer(api);
  }

  async verwijderSchema(id: string): Promise<void> {
    const api = this.vereistApi();
    await api.deleteSchedule(id);
    await this.synchroniseer(api);
  }

  async zetBudgetSoort(soort: 'envelope' | 'tracking'): Promise<void> {
    const api = this.vereistApi();
    const client = this.vereistClient();
    // Zoals Actual's eigen instelling: de gesynchroniseerde voorkeur, daarna de budgetcache opnieuw opbouwen.
    await client.send('preferences/save', { id: 'budgetType', value: soort });
    await client.send('reset-budget-cache', undefined);
    // Actual zet het type na de voorkeur op de achtergrond om; wacht tot het echt geldt.
    for (let poging = 0; poging < 50; poging++) {
      const voorkeuren = (await api.getPreferences()) as { budgetType?: string };
      if ((voorkeuren.budgetType ?? 'envelope') === soort) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await client.send('reset-budget-cache', undefined);
    await this.synchroniseer(api);
  }

  async zetBudgetBedragen(bedragen: readonly BudgetBedrag[]): Promise<void> {
    if (bedragen.length === 0) return;
    const api = this.vereistApi();
    await api.batchBudgetUpdates(async () => {
      for (const b of bedragen) await api.setBudgetAmount(b.maand, b.categorie, b.bedrag);
    });
    await this.synchroniseer(api);
  }

  private vereistClient(): Client {
    if (!this.client) throw new Error('Geen verbinding met Actual');
    return this.client;
  }

  /** Sluit de verbinding en de lokale database; nodig voordat een tijdelijke kopie weer opgeruimd kan worden. */
  async sluit(): Promise<void> {
    await this.api?.shutdown();
    this.api = undefined;
    this.client = undefined;
  }

  private vereistApi(): Api {
    if (!this.api) throw new Error('Geen verbinding met Actual');
    return this.api;
  }
}

export const ActualOmgevingSchema = z.object({
  ACTUAL_SERVER_URL: z.string().min(1),
  ACTUAL_BUDGET_ID: z.string().min(1),
  ACTUAL_DATA_DIR: z.string().default('/cache'),
  ACTUAL_SESSION_TOKEN: z.string().min(1),
  ACTUAL_ENCRYPTION_PASSWORD: z.string().optional(),
});
