import { describe, expect, it } from 'vitest';
import { bankControle, bankStatus } from '../src/domein/bankcontrole';
import { Boek } from '../src/domein/boek';
import type { Account } from '../src/domein/types';
import { boeking, rekening, VANDAAG, wereld } from './hulp';

const metBanksaldo = (saldi: Record<string, number>): Account[] =>
  wereld([]).accounts.map((a) => (a.id in saldi ? { ...a, balance_current: saldi[a.id] ?? null } : a));

const tx = [
  boeking('hoofd', '2026-09-01', 10_000, { starting_balance_flag: true }),
  boeking('hoofd', '2026-09-02', -2_500, { category: 'c-eten' }),
];

const boekMet = (saldi: Record<string, number>, extra = tx) =>
  new Boek(wereld(extra, { accounts: metBanksaldo(saldi) }), VANDAAG);

describe('bankStatus', () => {
  it('klopt als het saldo van de bank precies onze optelling is', () => {
    const boek = boekMet({ hoofd: 7_500 });
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening', { balance_current: 7_500 }))).toEqual({
      status: 'klopt',
      bank: 7_500,
      verschil: 0,
    });
  });

  it('wijkt af zodra het ook maar één cent scheelt, met het verschil bank min administratie', () => {
    const boek = boekMet({ hoofd: 7_501 });
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening', { balance_current: 7_501 }))).toEqual({
      status: 'wijkt-af',
      bank: 7_501,
      verschil: 1,
    });
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening', { balance_current: 7_000 }))?.verschil).toBe(-500);
  });

  it('is niet te controleren zonder banksaldo: dat is iets anders dan nul', () => {
    const boek = boekMet({});
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening'))).toBeNull();
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening', { balance_current: 0 }))?.status).toBe('wijkt-af');
  });

  it('telt een transactie met een datum in de toekomst niet mee, want de bank kent die ook nog niet', () => {
    const boek = boekMet({ hoofd: 7_500 }, [...tx, boeking('hoofd', '2026-10-05', -1_000, { category: 'c-eten' })]);
    expect(bankStatus(boek, rekening('hoofd', 'Hoofdrekening', { balance_current: 7_500 }))?.status).toBe('klopt');
  });
});

describe('bankControle', () => {
  it('verdeelt de rekeningen met een banksaldo in kloppend en afwijkend', () => {
    const boek = boekMet({ hoofd: 7_500, betaal: 100 });
    expect(bankControle(boek)).toEqual({
      klopt: ['Hoofdrekening'],
      wijktAf: [{ naam: 'Betaalrekening', verschil: 100 }],
    });
  });

  it('slaat rekeningen zonder banksaldo over en meldt dan niets', () => {
    expect(bankControle(boekMet({}))).toEqual({ klopt: [], wijktAf: [] });
  });

  it('slaat gesloten rekeningen over', () => {
    const accounts = metBanksaldo({ hoofd: 7_500, betaal: 999 }).map((a) =>
      a.id === 'betaal' ? { ...a, closed: true } : a,
    );
    const boek = new Boek(wereld(tx, { accounts }), VANDAAG);
    expect(bankControle(boek).wijktAf).toEqual([]);
  });

  it('neemt ook een verborgen rekening als PayPal mee: het is een echte bankrekening', () => {
    const accounts = [...metBanksaldo({}), rekening('paypal', 'PayPal', { offbudget: true, balance_current: 0 })];
    const boek = new Boek(wereld(tx, { accounts }), VANDAAG);
    expect(bankControle(boek).klopt).toEqual(['PayPal']);
  });
});
