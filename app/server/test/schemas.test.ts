import type { Reeks } from '@finos/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { FixtureBron } from '../src/bron/fixture';
import { Boek } from '../src/domein/boek';
import { plusMaanden } from '../src/domein/datum';
import { schemaPast, schemaPlan, vrijeNaam } from '../src/domein/schemas';
import { herkenTerugkerend } from '../src/domein/terugkerend';
import type { Schedule, Snapshot, Transaction } from '../src/domein/types';
import { HttpFout } from '../src/fout';
import { Gegevens } from '../src/gegevens';
import { Schrijver } from '../src/schrijven';
import { Wijzigingslog } from '../src/wijzigingslog';
import { boeking, wereld } from './hulp';

const VANDAAG = '2026-10-01';
const NU = new Date('2026-10-01T10:00:00Z');
const maanden = Array.from({ length: 6 }, (_, i) => plusMaanden('2026-09', i - 5));

/** Zes keer huur van € 950 op de 1e, betaald aan p-ah (de enige betaler in de testwereld). */
const huur = (bedrag = 95_000): Transaction[] =>
  maanden.map((m) =>
    boeking('hoofd', `${m}-01`, -bedrag, {
      payee: 'p-ah',
      category: 'c-huur',
      notes: 'Machtiging ID: H-1 Incassant ID: NL11ZZZ0011 Doorlopende incasso',
    }),
  );

const post = (extra: Partial<Schedule>): Schedule => ({
  id: 's1',
  name: 'Huur',
  next_date: '2026-10-01',
  completed: false,
  posts_transaction: false,
  payee: 'p-ah',
  account: 'hoofd',
  amount: -95_000,
  amountOp: 'isapprox',
  date: {},
  ...extra,
});

const reeksVan = (snapshot: Snapshot, oordelen = new Map<string, 'bevestigd' | 'genegeerd'>()) =>
  herkenTerugkerend(new Boek(snapshot, VANDAAG), oordelen);

describe('een terugkerende post bij een reeks', () => {
  it('koppelt een post met dezelfde rekening, tegenpartij en een passend bedrag', () => {
    const t = reeksVan(wereld(huur(), { schedules: [post({})] }));
    expect(t.reeksen[0]).toMatchObject({ rekeningId: 'hoofd', betalerId: 'p-ah', schema: { id: 's1', naam: 'Huur' } });
    expect(t.schemasZonderReeks).toEqual([]);
  });

  it('laat een post met een ander bedrag, een andere rekening of die afgerond is los', () => {
    const t = reeksVan(
      wereld(huur(), {
        schedules: [
          post({ id: 'ander-bedrag', amount: -20_000 }),
          post({ id: 'andere-rekening', account: 'betaal' }),
          post({ id: 'klaar', completed: true }),
        ],
      }),
    );
    expect(t.reeksen[0]?.schema).toBeNull();
    expect(t.schemasZonderReeks.map((s) => s.id)).toEqual(['ander-bedrag', 'andere-rekening']);
  });

  it('herkent een bereik (isbetween) dat overlapt', () => {
    const p = post({ amount: { num1: -100_000, num2: -90_000 }, amountOp: 'isbetween' });
    const r = reeksVan(wereld(huur())).reeksen[0] as Reeks;
    expect(schemaPast(p, r)).toBe(true);
    expect(schemaPast({ ...p, amount: { num1: -300_000, num2: -200_000 } }, r)).toBe(false);
  });
});

describe('het plan voor een post', () => {
  const r = (extra: Partial<Reeks>) => ({ ...(reeksVan(wereld(huur())).reeksen[0] as Reeks), ...extra });

  it('zet een vast bedrag als "ongeveer" en een wisselend bedrag als bereik, met teken', () => {
    expect(schemaPlan(r({}), 'id', 'Huur')).toMatchObject({
      amountOp: 'isapprox',
      amount: -95_000,
      datum: { frequency: 'monthly', interval: 1, start: '2026-10-01', endMode: 'never' },
    });
    expect(
      schemaPlan(r({ vast: false, bedragMin: 9_000, bedragMax: 12_000, ritme: 'kwartaal' }), 'id', 'Huur'),
    ).toMatchObject({ amountOp: 'isbetween', amount: { num1: -12_000, num2: -9_000 }, datum: { interval: 3 } });
    expect(schemaPlan(r({ richting: 'in', ritme: 'jaar' }), 'id', 'Huur')).toMatchObject({
      amount: 95_000,
      datum: { frequency: 'yearly' },
    });
  });

  it('kiest een naam die nog niet bestaat', () => {
    expect(vrijeNaam({ naam: 'Huur', ritme: 'maand' }, new Set())).toBe('Huur');
    expect(vrijeNaam({ naam: 'Huur', ritme: 'maand' }, new Set(['Huur']))).toBe('Huur (maandelijks)');
    expect(vrijeNaam({ naam: 'Huur', ritme: 'maand' }, new Set(['Huur', 'Huur (maandelijks)']))).toBe('Huur 2');
  });
});

/** Een bron die de demo-gegevens vervangt door een eigen kleine wereld. */
class TestBron extends FixtureBron {
  negeer = false;
  constructor(private readonly wereldje: Snapshot) {
    super({ vandaag: VANDAAG });
  }
  override async laad(): Promise<Snapshot> {
    return structuredClone(this.wereldje);
  }
  override async maakSchema(plan: Parameters<FixtureBron['maakSchema']>[0]): Promise<string> {
    if (this.negeer) return plan.id;
    this.wereldje.schedules = [
      ...(this.wereldje.schedules ?? []),
      {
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
      },
    ];
    return plan.id;
  }
  override async verwijderSchema(id: string): Promise<void> {
    this.wereldje.schedules = (this.wereldje.schedules ?? []).filter((s) => s.id !== id);
  }
}

describe('een post in Actual zetten', () => {
  let bron: TestBron;
  let gegevens: Gegevens;
  let log: Wijzigingslog;
  let schrijver: Schrijver;
  let wereldje: Snapshot;
  const sleutel = 'inc:uit:NL11ZZZ0011:H-1';
  const bevestigd = new Map([[sleutel, 'bevestigd' as const]]);

  beforeEach(async () => {
    wereldje = wereld(huur(), { schedules: [post({ id: 'ander', name: 'Albert Heijn', amount: -1_000 })] });
    bron = new TestBron(wereldje);
    gegevens = new Gegevens(bron, { nu: () => NU });
    log = new Wijzigingslog(null, () => NU);
    schrijver = new Schrijver({ bron, gegevens, log, nu: () => NU });
    await gegevens.ververs();
  });

  const fout = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e instanceof HttpFout ? [e.status, e.message] : e;
    }
    return 'geen fout';
  };

  it('weigert een reeks die je niet bevestigde of die niet bestaat', async () => {
    expect(await fout(schrijver.maakSchema(sleutel, new Map()))).toEqual([400, 'Bevestig de reeks eerst.']);
    expect(await fout(schrijver.maakSchema('bestaat-niet', bevestigd))).toEqual([
      404,
      'Deze reeks is niet (meer) herkend.',
    ]);
    expect(log.recent(10)).toEqual([]);
  });

  it('maakt de post met een vrije naam, controleert hem en draait hem terug', async () => {
    const uitkomst = await schrijver.maakSchema(sleutel, bevestigd);
    expect(uitkomst.naam).toBe('Albert Heijn (maandelijks)');
    expect(wereldje.schedules?.find((s) => s.id === uitkomst.schema)).toMatchObject({
      account: 'hoofd',
      payee: 'p-ah',
      amount: -95_000,
      amountOp: 'isapprox',
      posts_transaction: false,
    });
    expect(log.groep(uitkomst.groep)?.schema).toMatchObject({ id: uitkomst.schema, sleutel });
    expect(schrijver.wijzigingen(5).groepen[0]).toMatchObject({ aantal: 1 });
    expect(((await fout(schrijver.maakSchema(sleutel, bevestigd))) as unknown[])[0]).toBe(409);

    expect(await schrijver.terugdraaien(uitkomst.groep)).toEqual({
      teruggedraaid: 1,
      overgeslagen: 0,
      regelVerwijderd: false,
    });
    expect(wereldje.schedules?.map((s) => s.id)).toEqual(['ander']);
  });

  it('laat een post staan die je intussen in Actual aanpaste', async () => {
    const uitkomst = await schrijver.maakSchema(sleutel, bevestigd);
    const s = wereldje.schedules?.find((x) => x.id === uitkomst.schema);
    if (s) s.amount = -99_000;
    expect(await schrijver.terugdraaien(uitkomst.groep)).toMatchObject({ teruggedraaid: 0, overgeslagen: 1 });
    expect(wereldje.schedules?.some((x) => x.id === uitkomst.schema)).toBe(true);
  });

  it('meldt het als Actual de post niet maakte, met de poging in het log', async () => {
    bron.negeer = true;
    expect(await fout(schrijver.maakSchema(sleutel, bevestigd))).toEqual([
      502,
      'Actual heeft de terugkerende post niet (goed) verwerkt.',
    ]);
    expect(log.recent(1)[0]?.schema?.sleutel).toBe(sleutel);
  });
});
