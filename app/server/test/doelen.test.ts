import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DoelInvoer } from '@finos/shared';
import { describe, expect, it } from 'vitest';
import { DoelenOpslag } from '../src/doelenopslag';
import { Boek } from '../src/domein/boek';
import { plusMaanden } from '../src/domein/datum';
import { bouwDoelen, centenUitTekst, doelId, leesDoelenCsv } from '../src/domein/doelen';
import type { Transaction } from '../src/domein/types';
import { boeking, overboeking, wereld } from './hulp';

const VANDAAG = '2026-10-01';
const zesMaanden = Array.from({ length: 6 }, (_, i) => plusMaanden('2026-09', i - 5));

const start = (account: string, bedrag: number, datum = '2025-01-01') =>
  boeking(account, datum, bedrag, { starting_balance_flag: true });

/** Buffer: € 1.000 begin, daarna zes maanden € 200 erbij → € 2.200. */
const buffer = (): Transaction[] => [
  start('buffer', 100_000),
  ...zesMaanden.flatMap((m) => overboeking('hoofd', 'buffer', `${m}-25`, 20_000)),
];

const doel = (d: Partial<DoelInvoer>): DoelInvoer => ({
  id: 'd',
  naam: 'Buffer',
  rekeningId: 'buffer',
  soort: 'sparen',
  doelBedrag: 400_000,
  deadline: '2027-03-31',
  inlegPerMaand: null,
  prioriteit: 1,
  bevestigd: true,
  ...d,
});

const bouw = (tx: Transaction[], doelen: DoelInvoer[]) => bouwDoelen(new Boek(wereld(tx), VANDAAG), doelen, 'app');

describe('een spaardoel', () => {
  it('rekent voortgang, wat nog nodig is per maand en wanneer het zo bereikt wordt', () => {
    const [d] = bouw(buffer(), [doel({})]).doelen;
    expect(d).toMatchObject({
      rekening: 'Buffer',
      saldo: 220_000,
      resterend: 180_000,
      voortgang: 55,
      // Oktober t/m maart: zes maanden.
      nodigPerMaand: 30_000,
      gemiddeldeInleg: 20_000,
      verwachtBereikt: '2027-07',
      status: 'achter',
    });
    expect(d?.inleg).toHaveLength(12);
    expect(d?.inleg.at(-2)).toEqual({ maand: '2026-09', bedrag: 20_000 });
    expect(d?.inleg.at(-1)).toEqual({ maand: '2026-10', bedrag: 0 });
  });

  it('is op koers als het tempo genoeg is, en bereikt bij het doelbedrag', () => {
    const doelen = bouw(buffer(), [
      doel({ id: 'a', deadline: '2027-12-31' }),
      doel({ id: 'b', doelBedrag: 200_000 }),
      doel({ id: 'c', deadline: null }),
    ]).doelen;
    expect(doelen.map((d) => [d.id, d.status, d.nodigPerMaand])).toEqual([
      ['a', 'op-koers', 12_000],
      ['b', 'bereikt', null],
      ['c', 'onbekend', null],
    ]);
    expect(doelen[1]).toMatchObject({ resterend: 0, voortgang: 100, verwachtBereikt: null });
    expect(doelen[2]?.verwachtBereikt).toBe('2027-07');
  });

  it('telt de eerste, halve maand van een nieuwe rekening niet mee in het gemiddelde', () => {
    const tx = [
      ...overboeking('hoofd', 'buffer', '2026-08-20', 50_000),
      ...overboeking('hoofd', 'buffer', '2026-09-25', 10_000),
    ];
    expect(bouw(tx, [doel({})]).doelen[0]?.gemiddeldeInleg).toBe(10_000);
    expect(bouw([], [doel({})]).doelen[0]).toMatchObject({ gemiddeldeInleg: null, saldo: 0, status: 'onbekend' });
  });

  it('valt terug op de geplande inleg als er (nog) niets binnenkomt', () => {
    const [d] = bouw([start('buffer', 100_000)], [doel({ inlegPerMaand: 50_000 })]).doelen;
    expect(d).toMatchObject({
      gemiddeldeInleg: 0,
      nodigPerMaand: 50_000,
      status: 'op-koers',
      verwachtBereikt: '2027-04',
    });
  });

  it('weet niets zonder rekening, maar toont het doel wel', () => {
    const [d] = bouw(buffer(), [doel({ rekeningId: null, naam: 'Nieuwe laptop' })]).doelen;
    expect(d).toMatchObject({
      rekening: null,
      saldo: null,
      resterend: null,
      voortgang: null,
      nodigPerMaand: null,
      status: 'onbekend',
      inleg: [],
    });
  });
});

describe('een aflosdoel', () => {
  it('meet vanaf de hoogste bekende schuld en verzint geen rente', () => {
    const tx = [start('duo', -500_000), ...zesMaanden.flatMap((m) => overboeking('hoofd', 'duo', `${m}-10`, 10_000))];
    const [d] = bouw(tx, [
      doel({ naam: 'DUO', rekeningId: 'duo', soort: 'aflossen', doelBedrag: null, deadline: '2028-12-31' }),
    ]).doelen;
    expect(d).toMatchObject({
      saldo: -440_000,
      resterend: 440_000,
      voortgang: 12,
      gemiddeldeInleg: 10_000,
      // Oktober 2026 t/m december 2028: 27 maanden.
      nodigPerMaand: Math.ceil(440_000 / 27),
      status: 'achter',
    });
  });
});

describe('volgorde en wat nog kan', () => {
  it('sorteert op prioriteit en biedt alleen rekeningen zonder doel aan', () => {
    const t = bouw(buffer(), [doel({ id: 'z', naam: 'Later', prioriteit: 5, rekeningId: null }), doel({ id: 'a' })]);
    expect(t.doelen.map((d) => d.id)).toEqual(['a', 'z']);
    expect(t.beschikbaar.map((b) => b.naam)).not.toContain('Buffer');
    const leeg = bouw([...buffer(), start('duo', -300_000)], []);
    expect(leeg.beschikbaar).toContainEqual({ rekeningId: 'buffer', naam: 'Buffer', soort: 'sparen' });
    expect(leeg.beschikbaar).toContainEqual({ rekeningId: 'duo', naam: 'DUO', soort: 'aflossen' });
    expect(leeg.beschikbaar.map((b) => b.naam)).toEqual(['Buffer', 'DUO']);
  });
});

describe('de doelen uit de config', () => {
  it('leest bedragen met een komma, koppelt de pot aan de rekening en laat het onbekende leeg', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'doelen-'));
    const pad = path.join(map, 'doelen.csv');
    fs.writeFileSync(
      pad,
      `${String.fromCharCode(0xfeff)}pot;doel;deadline;inleg_pm;prioriteit;bevestigd\r\nBuffer;1.234,56;2027-01-31;100;1;ja\r\nBeleggen;;;50,5;;nee\r\n`,
    );
    const boek = new Boek(wereld([]), VANDAAG);
    expect(leesDoelenCsv(pad, boek)).toEqual([
      {
        id: 'buffer',
        naam: 'Buffer',
        rekeningId: 'buffer',
        soort: 'sparen',
        doelBedrag: 123_456,
        deadline: '2027-01-31',
        inlegPerMaand: 10_000,
        prioriteit: 1,
        bevestigd: true,
      },
      {
        id: 'beleggen',
        naam: 'Beleggen',
        rekeningId: null,
        soort: 'sparen',
        doelBedrag: null,
        deadline: null,
        inlegPerMaand: 5_050,
        prioriteit: 2,
        bevestigd: false,
      },
    ]);
    expect(leesDoelenCsv(path.join(map, 'bestaat-niet.csv'), boek)).toEqual([]);
  });

  it('maakt nette ids en leest bedragen', () => {
    expect(doelId('Jaarlijkse & Sociale Kosten')).toBe('jaarlijkse-sociale-kosten');
    expect(doelId('Café ☕')).toBe('cafe');
    expect(doelId('!!!')).toBe('doel');
    expect(centenUitTekst('9999,99')).toBe(999_999);
    expect(centenUitTekst(' ')).toBeNull();
    expect(centenUitTekst('veel')).toBeNull();
  });
});

describe('de opslag', () => {
  it('bewaart atomair en weigert te schrijven over een onleesbaar bestand', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'doelen-'));
    const pad = path.join(map, 'doelen.json');
    const opslag = new DoelenOpslag(pad);
    expect(opslag.alle()).toBeNull();
    opslag.bewaar([{ ...doel({}), id: 'buffer' }]);
    expect(new DoelenOpslag(pad).alle()).toEqual([{ ...doel({}), id: 'buffer' }]);
    expect(fs.readdirSync(map)).toEqual(['doelen.json']);

    fs.writeFileSync(pad, '{kapot');
    const kapot = new DoelenOpslag(pad);
    expect(kapot.probleem).toMatch(/niet te lezen/);
    expect(() => kapot.bewaar([])).toThrow(/niet te lezen/);
    expect(fs.readFileSync(pad, 'utf8')).toBe('{kapot');
  });
});
