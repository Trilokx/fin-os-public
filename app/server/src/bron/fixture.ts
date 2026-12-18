/**
 * Synthetische gegevens: een verzonnen administratie met dezelfde vorm als die
 * uit Actual. Voor tests, de demo-stand en de end-to-end-tests; er staat nooit
 * iets uit de echte administratie in.
 *
 * Deterministisch: dezelfde opties geven altijd dezelfde gegevens. Bevat met
 * opzet de lastige gevallen: overboekingen (gekoppeld), een splitsing, een
 * beginsaldo, rekeningen buiten budget, een transactie in de toekomst en een
 * paar transacties zonder categorie.
 */
import { randomUUID } from 'node:crypto';
import type { DoelInvoer, IsoDatum } from '@finos/shared';
import type { Boek } from '../domein/boek';
import { pasToe, type Stap } from '../domein/categorieomzetting';
import { amsterdamseDatum, dagenInMaand, maandVan, plusDagen, plusMaanden } from '../domein/datum';
import { alsEenvoudig, type RuweRegel, regelCategorie, regelToets } from '../domein/regelmodel';
import type { RegelInfo } from '../domein/regels';
import type { SchemaPlan } from '../domein/schemas';
import type { Account, Category, Group, Payee, Snapshot, Transaction } from '../domein/types';
import type { Omgeving } from '../omgeving';
import type {
  ActualBron,
  BoekingVelden,
  BudgetBedrag,
  CategorieWijziging,
  ImportBoeking,
  ImportUitkomst,
  NotitieWijziging,
} from './index';

export interface FixtureOpties {
  /** De kalenderdag die "vandaag" is. */
  vandaag: IsoDatum;
  /** Aantal maanden geschiedenis, de lopende meegeteld. */
  maanden?: number;
  seed?: number;
}

/** Kleine deterministische generator (mulberry32). */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REKENINGEN: ReadonlyArray<readonly [naam: string, buitenBudget: boolean, begin: number]> = [
  ['Hoofdrekening', false, 250_000],
  ['Betaalrekening', false, 40_000],
  ['Creditcard', false, 0],
  ['Buffer', false, 400_000],
  ['Reizen', false, 90_000],
  ['Wonen & Vervanging', false, 120_000],
  ['Jaarlijkse & Sociale Kosten', false, 60_000],
  ['Zorg & Gezondheid', false, 30_000],
  ['Transport', false, 45_000],
  ['Kleding', false, 15_000],
  ['DBX', false, 20_000],
  ['PayPal', true, 0],
  ['Pensioen BND', true, 2_450_000],
  ['DUO', true, -1_850_000],
  ['Freo lening', true, -620_000],
];

/** De rekeningen met een bankkoppeling: alleen daar bewaart Actual een banksaldo. */
const GEKOPPELD = new Set(['Hoofdrekening', 'Betaalrekening', 'PayPal']);

/** Wie met de pinpas of telefoon betaald wordt, en wie via een incasso: bepaalt hoe de banktekst eruitziet. */
const PINBETALERS = new Set(['Albert Heijn', 'Jumbo', 'Shell', 'NS', 'Restaurant De Kroeg']);
const INCASSANTEN = new Set(['Eneco', 'Verhuurder', 'Netflix', 'Spotify', 'GitHub']);

const GROEPEN: ReadonlyArray<readonly [naam: string, inkomen: boolean, categorieen: readonly string[]]> = [
  ['Inkomen', true, ['Salaris', 'Overig inkomen']],
  ['Wonen', false, ['Huur', 'Energie']],
  ['Boodschappen & eten', false, ['Boodschappen', 'Uit eten']],
  ['Vervoer', false, ['Brandstof', 'OV']],
  ['Abonnementen', false, ['Streaming', 'Software']],
  ['Vermogensopbouw', false, ['Sparen']],
  ['Schuld', false, ['Onbekend']],
];

const WINKELS = [
  'Werkgever BV',
  'Verhuurder',
  'Albert Heijn',
  'Jumbo',
  'Restaurant De Kroeg',
  'Shell',
  'NS',
  'Netflix',
  'Spotify',
  'GitHub',
  'Eneco',
  'Bol',
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function maakFixture({ vandaag, maanden = 26, seed = 7 }: FixtureOpties): Snapshot {
  const rnd = generator(seed);
  const tussen = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));

  const accounts: Account[] = REKENINGEN.map(([name, offbudget]) => ({
    id: `rek-${slug(name)}`,
    name,
    offbudget,
    closed: false,
    balance_current: null,
    gekoppeld: GEKOPPELD.has(name),
  }));
  const groups: Group[] = GROEPEN.map(([naam]) => ({ id: `groep-${slug(naam)}`, name: naam }));
  const categories: Category[] = GROEPEN.flatMap(([groep, inkomen, namen]) =>
    namen.map((naam) => ({
      id: `cat-${slug(naam)}`,
      name: naam,
      group_id: `groep-${slug(groep)}`,
      is_income: inkomen,
      hidden: false,
    })),
  );
  const payees: Payee[] = [
    ...WINKELS.map((name) => ({ id: `payee-${slug(name)}`, name, transfer_acct: null })),
    ...accounts.map((a) => ({ id: `payee-naar-${a.id}`, name: '', transfer_acct: a.id })),
  ];

  const rek = (naam: string) => `rek-${slug(naam)}`;
  const cat = (naam: string) => `cat-${slug(naam)}`;
  const winkel = (naam: string) => `payee-${slug(naam)}`;

  const tx: Transaction[] = [];
  let teller = 0;
  const nieuw = (
    t: Omit<Transaction, 'id' | 'sort_order' | 'starting_balance_flag' | 'is_parent'> & Partial<Transaction>,
  ): Transaction => {
    teller += 1;
    const volledig: Transaction = {
      starting_balance_flag: false,
      is_parent: false,
      sort_order: 1_000_000 - teller,
      ...t,
      id: `tx-${String(teller).padStart(5, '0')}`,
    };
    tx.push(volledig);
    return volledig;
  };
  /** De tekst die de bank meegeeft, zoals Actual hem in de notities bewaart. */
  const banktekst = (datum: IsoDatum, betaler: string): string | null => {
    const dag = `${datum.slice(8, 10)}-${datum.slice(5, 7)}-${datum.slice(0, 4)}`;
    if (PINBETALERS.has(betaler)) {
      return `${betaler} 1234 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: ${dag} Tijd: 12:00 Transactie: I12345 Term: BS1234 Apple Pay`;
    }
    if (INCASSANTEN.has(betaler)) {
      return `Naam: ${betaler} Omschrijving: Termijn ${datum.slice(0, 7)} IBAN: NL00DEMO0000000000 Kenmerk: 12345 Machtiging ID: M-${slug(betaler)} Incassant ID: NL00ZZZ${betaler
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .padEnd(8, 'X')
        .slice(0, 8)} Doorlopende incasso Valutadatum: ${dag}`;
    }
    return null;
  };
  const uitgave = (datum: IsoDatum, rekening: string, bedrag: number, betaler: string, categorie: string | null) =>
    nieuw({
      account: rek(rekening),
      date: datum,
      amount: -bedrag,
      payee: winkel(betaler),
      category: categorie ? cat(categorie) : null,
      imported_payee: betaler.toUpperCase(),
      notes: banktekst(datum, betaler),
    });
  const inkomst = (datum: IsoDatum, rekening: string, bedrag: number, betaler: string, categorie: string) =>
    nieuw({
      account: rek(rekening),
      date: datum,
      amount: bedrag,
      payee: winkel(betaler),
      category: cat(categorie),
      imported_payee: betaler.toUpperCase(),
    });
  /** Twee gekoppelde helften: geld van de ene eigen rekening naar de andere. */
  const overboeking = (datum: IsoDatum, van: string, naar: string, bedrag: number, categorie: string | null = null) => {
    const uit = nieuw({
      account: rek(van),
      date: datum,
      amount: -bedrag,
      payee: `payee-naar-${rek(naar)}`,
      category: categorie ? cat(categorie) : null,
    });
    const in_ = nieuw({
      account: rek(naar),
      date: datum,
      amount: bedrag,
      payee: `payee-naar-${rek(van)}`,
      category: null,
      transfer_id: uit.id,
    });
    uit.transfer_id = in_.id;
  };

  const huidig = maandVan(vandaag);
  const eerste = plusMaanden(huidig, -(maanden - 1));

  // Beginsaldi op de eerste dag van de geschiedenis.
  for (const [naam, , begin] of REKENINGEN) {
    if (begin === 0) continue;
    nieuw({
      account: rek(naam),
      date: `${eerste}-01`,
      amount: begin,
      payee: null,
      category: null,
      starting_balance_flag: true,
      notes: 'Beginsaldo',
    });
  }

  for (let i = 0; i < maanden; i++) {
    const m = plusMaanden(eerste, i);
    const dag = (d: number) => `${m}-${String(Math.min(d, dagenInMaand(m))).padStart(2, '0')}`;
    /** Alleen wat op of vóór vandaag valt; de toekomst voegen we apart toe. */
    const doe = (datum: IsoDatum, actie: () => void) => {
      if (datum <= vandaag) actie();
    };

    doe(dag(1), () => uitgave(dag(1), 'Hoofdrekening', 110_000, 'Verhuurder', 'Huur'));
    doe(dag(5), () => uitgave(dag(5), 'Hoofdrekening', 9_500 + tussen(-800, 800), 'Eneco', 'Energie'));
    doe(dag(8), () => uitgave(dag(8), 'Creditcard', 1_399, 'Netflix', 'Streaming'));
    doe(dag(12), () => uitgave(dag(12), 'Creditcard', 1_099, 'Spotify', 'Streaming'));
    doe(dag(15), () => uitgave(dag(15), 'Creditcard', 400, 'GitHub', 'Software'));
    doe(dag(24), () => inkomst(dag(24), 'Hoofdrekening', 280_000, 'Werkgever BV', 'Salaris'));

    for (let k = tussen(6, 9); k > 0; k--) {
      const d = dag(tussen(1, 28));
      doe(d, () =>
        uitgave(d, 'Hoofdrekening', tussen(1_500, 8_500), rnd() < 0.6 ? 'Albert Heijn' : 'Jumbo', 'Boodschappen'),
      );
    }
    for (let k = tussen(2, 4); k > 0; k--) {
      const d = dag(tussen(1, 28));
      doe(d, () => uitgave(d, 'Creditcard', tussen(2_500, 6_500), 'Restaurant De Kroeg', 'Uit eten'));
    }
    for (let k = 2; k > 0; k--) {
      const d = dag(tussen(1, 28));
      doe(d, () => uitgave(d, 'Betaalrekening', tussen(4_000, 7_000), 'Shell', 'Brandstof'));
    }
    for (let k = 3; k > 0; k--) {
      const d = dag(tussen(1, 28));
      doe(d, () => uitgave(d, 'Betaalrekening', tussen(300, 2_400), 'NS', 'OV'));
    }

    // Overboekingen tussen eigen rekeningen, met een creditcardaflossing.
    doe(dag(25), () => overboeking(dag(25), 'Hoofdrekening', 'Buffer', 30_000));
    doe(dag(25), () => overboeking(dag(25), 'Hoofdrekening', 'Reizen', 10_000));
    doe(dag(26), () => overboeking(dag(26), 'Hoofdrekening', 'Betaalrekening', 20_000));
    doe(dag(27), () => {
      const kaart = tx
        .filter((t) => t.account === rek('Creditcard') && maandVan(t.date) === m && t.amount < 0 && !t.transfer_id)
        .reduce((s, t) => s - t.amount, 0);
      if (kaart > 0) overboeking(dag(27), 'Hoofdrekening', 'Creditcard', kaart);
    });
    // Pensioen en studieschuld: geen uitgave, wel geld dat weggaat.
    doe(dag(26), () => uitgave(dag(26), 'Hoofdrekening', 25_000, 'Werkgever BV', 'Sparen'));
    doe(dag(20), () => overboeking(dag(20), 'Hoofdrekening', 'DUO', 5_800));
    // Rente op een spaarpot.
    doe(dag(28), () =>
      nieuw({
        account: rek('Buffer'),
        date: dag(28),
        amount: 250 + tussen(0, 150),
        payee: null,
        category: cat('Overig inkomen'),
      }),
    );
  }

  // Een splitsing: de ouderregel telt niet, de kinderen wel.
  const splitsDatum = plusDagen(vandaag, -6);
  const ouder = nieuw({
    account: rek('Hoofdrekening'),
    date: splitsDatum,
    amount: -6_000,
    payee: winkel('Bol'),
    category: null,
    is_parent: true,
  });
  nieuw({
    account: rek('Hoofdrekening'),
    date: splitsDatum,
    amount: -4_000,
    payee: winkel('Bol'),
    category: cat('Boodschappen'),
    parent_id: ouder.id,
  });
  nieuw({
    account: rek('Hoofdrekening'),
    date: splitsDatum,
    amount: -2_000,
    payee: winkel('Bol'),
    category: cat('Onbekend'),
    parent_id: ouder.id,
  });

  // Twee recente transacties zonder categorie en één in de toekomst.
  uitgave(plusDagen(vandaag, -2), 'Creditcard', 2_350, 'Bol', null);
  uitgave(plusDagen(vandaag, -1), 'Hoofdrekening', 1_240, 'Jumbo', null);
  uitgave(plusDagen(vandaag, 3), 'Hoofdrekening', 4_999, 'Bol', 'Boodschappen');
  // Een tegenpartij die alleen als bankomschrijving bestaat: nog geen betaler, dus de naam moet schoongemaakt worden.
  nieuw({
    account: rek('Betaalrekening'),
    date: plusDagen(vandaag, -3),
    amount: -1_875,
    payee: null,
    category: null,
    imported_payee: 'BAKKERIJ DE GRAAF 5521 UTRECHT NLD',
  });

  // De bank meldt het saldo van de gekoppelde rekeningen bij de laatste sync: precies onze optelling.
  for (const a of accounts) {
    if (!GEKOPPELD.has(a.name)) continue;
    a.balance_current = tx
      .filter((t) => t.account === a.id && !t.is_parent && t.date <= vandaag)
      .reduce((som, t) => som + t.amount, 0);
  }

  return { accounts, categories, groups, payees, tx, budget: maakBudget(vandaag, maanden) };
}

/**
 * Een budget zoals het nu in Actual staat: een vast plan per maand, met de
 * kwalen die de echte administratie had erin: één negatieve begroting en één
 * maand vooruit begroot.
 */
const PLAN: Readonly<Record<string, number>> = {
  'cat-huur': 110_000,
  'cat-energie': 9_500,
  'cat-boodschappen': 30_000,
  'cat-uit-eten': 8_000,
  'cat-brandstof': 7_000,
  'cat-ov': 3_000,
  'cat-streaming': 2_000,
  'cat-software': 1_000,
  'cat-sparen': 20_000,
};

function maakBudget(vandaag: IsoDatum, aantal: number): NonNullable<Snapshot['budget']> {
  const nu = maandVan(vandaag);
  const maanden: NonNullable<Snapshot['budget']>['maanden'] = [];
  for (let i = -aantal; i <= 2; i++) {
    const maand = plusMaanden(nu, i);
    const regels = Object.entries(PLAN).map(([categorie, begroot]) => ({
      categorie,
      // Twee maanden vooruit is er nog niets begroot, op één categorie na.
      begroot: i === 2 ? (categorie === 'cat-uit-eten' ? 5_000 : 0) : begroot,
      besteed: 0,
      saldo: 0,
    }));
    if (i === -3) regels.push({ categorie: 'cat-onbekend', begroot: -2_500, besteed: 0, saldo: 0 });
    maanden.push({ maand, regels });
  }
  return { soort: 'envelope', maanden };
}

/** De bijbehorende omgeving voor de demo-stand: alles gezond, met één aandachtspunt. */
export function fixtureOmgeving(nu: Date): Omgeving {
  return {
    naam: 'Demo',
    nu,
    laatsteSync: new Date(nu.getTime() - 2 * 3_600_000),
    creditcardTot: null,
    bankVerval: plusDagen(amsterdamseDatum(nu), 120),
    payPalZonderWinkel: { aantal: 2, totaal: 3_450 },
    controle: { afwijkingen: 0 },
    ketenFout: null,
    vermogenBuiten: [
      { naam: 'Vastgoed (demo)', waarde: 21_000_000, notitie: 'Voorbeeld. Telt nog niet mee in je nettovermogen.' },
    ],
    bankKoppelingen: [
      { bron: 'ING', rekeningen: 2, geldigTot: plusDagen(amsterdamseDatum(nu), 120) },
      { bron: 'PayPal', rekeningen: 1, geldigTot: plusDagen(amsterdamseDatum(nu), 120) },
    ],
    backupLokaal: `${amsterdamseDatum(nu)}T07:33`,
    backupMac: { tijd: `${amsterdamseDatum(nu)}T07:34`, laatsteGoed: true },
    vermogenBevestigd: [
      { naam: 'Pensioen BND', soort: 'bezit', waarde: 2_450_000 },
      { naam: 'Crypto', soort: 'bezit', waarde: 0 },
    ],
    problemen: [],
  };
}

function regelVan(id: string, op: 'contains' | 'matches', waarde: string, categorie: string): RuweRegel {
  return {
    id,
    stage: null,
    conditionsOp: 'and',
    conditions: [{ field: 'imported_payee', op, value: waarde }],
    actions: [{ op: 'set', field: 'category', value: categorie }],
  };
}

/** De demo-doelen: drie spaarpotten, een lening om af te lossen en een doel zonder eigen rekening. */
export function fixtureDoelen(boek: Boek): DoelInvoer[] {
  const id = (naam: string) => boek.rekeningVanNaam(naam)?.id ?? null;
  const doel = (d: Omit<DoelInvoer, 'id'> & { id: string }): DoelInvoer => d;
  return [
    doel({
      id: 'buffer',
      naam: 'Buffer',
      rekeningId: id('Buffer'),
      soort: 'sparen',
      doelBedrag: 1_500_000,
      deadline: null,
      inlegPerMaand: 25_000,
      prioriteit: 1,
      bevestigd: true,
    }),
    doel({
      id: 'reizen',
      naam: 'Reizen',
      rekeningId: id('Reizen'),
      soort: 'sparen',
      doelBedrag: 600_000,
      deadline: '2027-06-30',
      inlegPerMaand: 15_000,
      prioriteit: 2,
      bevestigd: true,
    }),
    doel({
      id: 'wonen-vervanging',
      naam: 'Wonen & Vervanging',
      rekeningId: id('Wonen & Vervanging'),
      soort: 'sparen',
      doelBedrag: 300_000,
      deadline: '2027-12-31',
      inlegPerMaand: null,
      prioriteit: 3,
      bevestigd: false,
    }),
    doel({
      id: 'freo-lening',
      naam: 'Freo lening',
      rekeningId: id('Freo lening'),
      soort: 'aflossen',
      doelBedrag: null,
      deadline: '2028-12-31',
      inlegPerMaand: null,
      prioriteit: 4,
      bevestigd: true,
    }),
    doel({
      id: 'nieuwe-laptop',
      naam: 'Nieuwe laptop',
      rekeningId: null,
      soort: 'sparen',
      doelBedrag: 150_000,
      deadline: '2027-03-31',
      inlegPerMaand: null,
      prioriteit: 5,
      bevestigd: false,
    }),
  ];
}

export class FixtureBron implements ActualBron {
  private readonly snapshot: Snapshot;
  /** De regels die "Actual" heeft; er staat er één die Netflix indeelt. */
  /** De regels van "Actual": één eenvoudige, twee met een patroon (waarvan één niets meer raakt) en één met een bedrag. */
  private regelLijst: RuweRegel[] = [
    regelVan('regel-netflix', 'contains', 'netflix', 'cat-streaming'),
    regelVan('regel-boodschappen', 'matches', 'albert heijn|jumbo', 'cat-boodschappen'),
    regelVan('regel-oud', 'matches', 'oude sportschool', 'cat-onbekend'),
    {
      ...regelVan('regel-tank', 'matches', '^shell', 'cat-brandstof'),
      conditions: [
        { field: 'imported_payee', op: 'matches', value: '^shell' },
        { field: 'amount', op: 'gt', value: 1_000, options: { outflow: true } },
      ],
    },
  ];
  private regelTeller = 0;

  constructor(opties: FixtureOpties) {
    this.snapshot = maakFixture(opties);
  }

  async verbind(): Promise<void> {}

  async laad(): Promise<Snapshot> {
    return structuredClone(this.snapshot);
  }

  async zetCategorie(id: string, categorie: string | null): Promise<void> {
    await this.zetCategorieen([{ id, categorie }]);
  }

  async zetCategorieen(wijzigingen: readonly CategorieWijziging[]): Promise<void> {
    // Alles of niets, zoals één batch in Actual: eerst controleren, dan pas wijzigen.
    const doel = wijzigingen.map((w) => {
      const t = this.snapshot.tx.find((x) => x.id === w.id);
      if (!t) throw new Error('Transactie niet gevonden');
      return { t, categorie: w.categorie };
    });
    for (const { t, categorie } of doel) t.category = categorie;
  }

  async zetNotities(wijzigingen: readonly NotitieWijziging[]): Promise<void> {
    const doel = wijzigingen.map((w) => {
      const t = this.snapshot.tx.find((x) => x.id === w.id);
      if (!t) throw new Error('Transactie niet gevonden');
      return { t, notitie: w.notitie };
    });
    for (const { t, notitie } of doel) t.notes = notitie;
  }

  async regels(): Promise<RegelInfo[]> {
    return this.regelLijst.flatMap((r) => alsEenvoudig(r) ?? []);
  }

  async maakRegel(tekst: string, categorieId: string, aangevraagdId?: string): Promise<string> {
    const id = aangevraagdId ?? `regel-${++this.regelTeller}`;
    this.regelLijst.push(regelVan(id, 'contains', tekst, categorieId));
    return id;
  }

  async alleRegels(): Promise<RuweRegel[]> {
    return structuredClone(this.regelLijst);
  }

  async zetRegel(regel: RuweRegel): Promise<void> {
    const i = this.regelLijst.findIndex((r) => r.id === regel.id);
    if (i < 0) throw new Error('Regel niet gevonden');
    this.regelLijst[i] = structuredClone(regel);
  }

  async herstelRegel(regel: RuweRegel): Promise<string> {
    const id = `regel-${++this.regelTeller}`;
    this.regelLijst.push({ ...structuredClone(regel), id });
    return id;
  }

  async verwijderRegel(id: string): Promise<void> {
    const i = this.regelLijst.findIndex((r) => r.id === id);
    if (i >= 0) this.regelLijst.splice(i, 1);
  }

  async maakRekening(naam: string, buitenBudget: boolean): Promise<string> {
    const id = `rek-${randomUUID()}`;
    this.snapshot.accounts.push({
      id,
      name: naam,
      offbudget: buitenBudget,
      closed: false,
      balance_current: null,
      gekoppeld: false,
    });
    this.snapshot.payees.push({ id: `payee-naar-${id}`, name: '', transfer_acct: id });
    return id;
  }

  async wijzigRekening(id: string, velden: { name?: string; closed?: boolean }): Promise<void> {
    const a = this.snapshot.accounts.find((a) => a.id === id);
    if (!a) throw new Error('Rekening niet gevonden');
    Object.assign(a, velden);
  }

  async verwijderRekening(id: string): Promise<void> {
    if (this.snapshot.tx.some((t) => t.account === id)) throw new Error('Rekening bevat boekingen');
    this.snapshot.accounts = this.snapshot.accounts.filter((a) => a.id !== id);
    this.snapshot.payees = this.snapshot.payees.filter((p) => p.transfer_acct !== id);
  }

  async voegBoeking(boeking: Transaction): Promise<void> {
    this.snapshot.tx.push(structuredClone(boeking));
  }

  async verwijderBoeking(id: string): Promise<void> {
    this.snapshot.tx = this.snapshot.tx.filter((t) => t.id !== id);
  }

  /** Zoals Actual: eerst op kenmerk, dan een bestaande boeking zonder kenmerk met hetzelfde bedrag binnen 7 dagen. */
  async importeer(rekeningId: string, boekingen: readonly ImportBoeking[], proef: boolean): Promise<ImportUitkomst> {
    const op = this.snapshot.tx.filter((t) => t.account === rekeningId);
    const bezet = new Set<string>();
    const uit: ImportUitkomst = { toegevoegd: [], gekoppeld: [], aanwezig: 0, fouten: [] };
    const nieuw: Transaction[] = [];
    const koppel: Array<{ t: Transaction; b: ImportBoeking }> = [];
    for (const b of boekingen) {
      const zelfde = op.find((t) => t.imported_id === b.imported_id);
      if (zelfde) {
        bezet.add(zelfde.id);
        uit.aanwezig++;
        continue;
      }
      const dag = 86_400_000;
      const kandidaat = op.find(
        (t) =>
          !bezet.has(t.id) &&
          !t.imported_id &&
          t.amount === b.amount &&
          Math.abs(Date.parse(t.date) - Date.parse(b.date)) <= 7 * dag,
      );
      if (kandidaat) {
        bezet.add(kandidaat.id);
        uit.gekoppeld.push({ id: kandidaat.id, importedId: b.imported_id });
        koppel.push({ t: kandidaat, b });
        continue;
      }
      const id = `imp-${randomUUID()}`;
      uit.toegevoegd.push(id);
      nieuw.push({
        id,
        account: rekeningId,
        date: b.date,
        amount: b.amount,
        imported_payee: b.imported_payee,
        imported_id: b.imported_id,
        notes: b.notes || null,
        category: this.regelCategorie(b.imported_payee),
        starting_balance_flag: false,
        is_parent: false,
        cleared: true,
      });
    }
    if (!proef) {
      for (const { t, b } of koppel) {
        t.imported_id = b.imported_id;
        t.imported_payee = b.imported_payee;
        t.notes = t.notes || b.notes || null;
      }
      this.snapshot.tx.push(...nieuw);
    }
    return uit;
  }

  /** De categorie die de eerste regel van "Actual" zou zetten. */
  private regelCategorie(omschrijving: string): string | null {
    for (const r of this.regelLijst) {
      const toets = regelToets(r);
      const c = regelCategorie(r);
      if (
        toets &&
        c &&
        toets({ id: '', account: '', date: '', amount: -1, imported_payee: omschrijving } as Transaction)
      )
        return c;
    }
    return null;
  }

  /** Zoals Actual: samenvoegen verplaatst transacties en telt de begrotingen van het huidige type op. */
  async zetCategorieenOm(stappen: readonly Stap[]): Promise<Record<string, string>> {
    return pasToe(this.snapshot, this.regelLijst, stappen, () => `groep-${randomUUID()}`);
  }

  async zetVelden(velden: readonly BoekingVelden[]): Promise<void> {
    for (const v of velden) {
      const t = this.snapshot.tx.find((x) => x.id === v.id);
      if (!t) throw new Error('Transactie niet gevonden');
      Object.assign(t, v);
    }
  }

  async maakSchema(plan: SchemaPlan): Promise<string> {
    const posten = this.snapshot.schedules ?? [];
    if (posten.some((s) => s.name === plan.naam)) throw new Error('Cannot create schedules with the same name');
    posten.push({
      id: plan.id,
      name: plan.naam,
      next_date: plan.datum.start,
      completed: false,
      posts_transaction: false,
      payee: plan.betalerId,
      account: plan.rekeningId,
      amount: plan.amount,
      amountOp: plan.amountOp,
      date: plan.datum,
    });
    this.snapshot.schedules = posten;
    return plan.id;
  }

  async maakCategorie(
    naam: string,
    groep: { id: string } | { nieuw: string },
  ): Promise<{ categorieId: string; groepId: string }> {
    if (this.snapshot.categories.some((c) => c.name.toLowerCase() === naam.toLowerCase())) {
      throw new Error('category name already exists');
    }
    let groepId: string;
    if ('id' in groep) groepId = groep.id;
    else {
      groepId = `groep-${randomUUID()}`;
      this.snapshot.groups.push({ id: groepId, name: groep.nieuw });
    }
    const categorieId = `cat-${randomUUID()}`;
    this.snapshot.categories.push({ id: categorieId, name: naam, group_id: groepId, is_income: false, hidden: false });
    return { categorieId, groepId };
  }

  async verbergCategorie(categorieId: string, verborgen: boolean): Promise<void> {
    this.snapshot.categories = this.snapshot.categories.map((c) =>
      c.id === categorieId ? { ...c, hidden: verborgen } : c,
    );
  }

  async verwijderCategorie(categorieId: string, groepId: string | null): Promise<void> {
    this.snapshot.categories = this.snapshot.categories.filter((c) => c.id !== categorieId);
    if (groepId) this.snapshot.groups = this.snapshot.groups.filter((g) => g.id !== groepId);
  }

  async verwijderSchema(id: string): Promise<void> {
    this.snapshot.schedules = (this.snapshot.schedules ?? []).filter((s) => s.id !== id);
  }

  /** De bedragen per budgettype, zoals Actual ze in twee tabellen bewaart. */
  private readonly perSoort = new Map<'envelope' | 'tracking', NonNullable<Snapshot['budget']>['maanden']>();

  async zetBudgetSoort(soort: 'envelope' | 'tracking'): Promise<void> {
    const budget = this.snapshot.budget;
    if (!budget || budget.soort === soort) return;
    this.perSoort.set(budget.soort, budget.maanden);
    budget.soort = soort;
    budget.maanden = this.perSoort.get(soort) ?? budget.maanden.map((m) => ({ maand: m.maand, regels: [] }));
  }

  async zetBudgetBedragen(bedragen: readonly BudgetBedrag[]): Promise<void> {
    const budget = this.snapshot.budget;
    if (!budget) throw new Error('Geen budget');
    for (const b of bedragen) {
      let maand = budget.maanden.find((m) => m.maand === b.maand);
      if (!maand) {
        maand = { maand: b.maand, regels: [] };
        budget.maanden.push(maand);
        budget.maanden.sort((x, y) => x.maand.localeCompare(y.maand));
      }
      const regel = maand.regels.find((r) => r.categorie === b.categorie);
      if (regel) regel.begroot = b.bedrag;
      else maand.regels.push({ categorie: b.categorie, begroot: b.bedrag, besteed: 0, saldo: 0 });
    }
  }
}
