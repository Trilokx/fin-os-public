import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { boeking, categorie, overboeking, VANDAAG, wereld } from './hulp';

describe('Boek: soort van een transactie', () => {
  it('herkent inkomen, uitgave en vermogensopbouw aan de categorie', () => {
    const salaris = boeking('hoofd', '2026-09-24', 280_000, { category: 'c-salaris' });
    const huur = boeking('hoofd', '2026-09-01', -110_000, { category: 'c-huur' });
    const sparen = boeking('hoofd', '2026-09-26', -25_000, { category: 'c-sparen' });
    const boek = new Boek(wereld([salaris, huur, sparen]), VANDAAG);
    expect(boek.soort(salaris)).toBe('in');
    expect(boek.soort(huur)).toBe('uit');
    // Vermogensopbouw is geld dat je bezit, geen uitgave.
    expect(boek.soort(sparen)).toBe('intern');
  });

  it('telt een gekoppelde overboeking nooit als inkomen of uitgave', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-25', 30_000);
    const boek = new Boek(wereld([uit, in_]), VANDAAG);
    expect(boek.isOverboeking(uit)).toBe(true);
    expect(boek.soort(uit)).toBe('intern');
    expect(boek.soort(in_)).toBe('intern');
  });

  it('herkent een overboeking ook als alleen de begunstigde naar een eigen rekening wijst', () => {
    const half = boeking('hoofd', '2026-09-25', -5_000, { payee: 'p-naar-buffer', transfer_id: null });
    const boek = new Boek(wereld([half]), VANDAAG);
    expect(boek.isOverboeking(half)).toBe(true);
    expect(boek.soort(half)).toBe('intern');
  });

  it('telt beginsaldo en rekeningen buiten budget niet mee', () => {
    const begin = boeking('hoofd', '2025-01-01', 250_000, { starting_balance_flag: true });
    const pensioen = boeking('pensioen', '2026-09-01', 10_000, { category: 'c-salaris' });
    const boek = new Boek(wereld([begin, pensioen]), VANDAAG);
    expect(boek.soort(begin)).toBe('intern');
    expect(boek.soort(pensioen)).toBe('intern');
  });

  it('zonder categorie is "geen": onbekend, niet stilzwijgend een uitgave', () => {
    const t = boeking('hoofd', '2026-09-10', -1_000);
    const boek = new Boek(wereld([t]), VANDAAG);
    expect(boek.soort(t)).toBe('geen');
  });

  it('een onbekende categorie-id geldt als zonder categorie', () => {
    const t = boeking('hoofd', '2026-09-10', -1_000, { category: 'bestaat-niet' });
    const boek = new Boek(wereld([t]), VANDAAG);
    expect(boek.soort(t)).toBe('geen');
  });

  it('een verborgen categorie telt gewoon mee', () => {
    const snapshot = wereld([boeking('hoofd', '2026-09-10', -1_000, { category: 'c-oud' })], {
      categories: [...wereld([]).categories, categorie('c-oud', 'Oud', 'g-vast', { hidden: true })],
    });
    const boek = new Boek(snapshot, VANDAAG);
    const eerste = boek.tx[0];
    expect(eerste && boek.soort(eerste)).toBe('uit');
  });
});

describe('Boek: wat meetelt', () => {
  it('laat de ouderregel van een splitsing weg: de kinderen dragen de bedragen', () => {
    const ouder = boeking('hoofd', '2026-09-20', -6_000, { is_parent: true });
    const kind1 = boeking('hoofd', '2026-09-20', -4_000, { category: 'c-eten' });
    const kind2 = boeking('hoofd', '2026-09-20', -2_000, { category: 'c-huur' });
    const boek = new Boek(wereld([ouder, kind1, kind2]), VANDAAG);
    expect(boek.tx).toHaveLength(2);
    expect(boek.saldo('hoofd')).toBe(-6_000);
  });

  it('negeert transacties na vandaag in saldo en totalen', () => {
    const nu = boeking('hoofd', '2026-09-30', 1_000);
    const later = boeking('hoofd', '2026-10-01', 5_000);
    const boek = new Boek(wereld([nu, later]), VANDAAG);
    expect(boek.saldo('hoofd')).toBe(1_000);
    expect(boek.toekomstig).toBe(1);
  });

  it('het saldo is de som van alle transacties, beginsaldo inbegrepen', () => {
    const boek = new Boek(
      wereld([
        boeking('hoofd', '2025-01-01', 250_000, { starting_balance_flag: true }),
        boeking('hoofd', '2026-09-01', -110_000, { category: 'c-huur' }),
        boeking('hoofd', '2026-09-24', 280_000, { category: 'c-salaris' }),
      ]),
      VANDAAG,
    );
    expect(boek.saldo('hoofd')).toBe(420_000);
    expect(boek.saldo('betaal')).toBe(0);
  });

  it('vindt de eerste echte boeking, dus niet het beginsaldo en niet buiten budget', () => {
    const boek = new Boek(
      wereld([
        boeking('hoofd', '2020-01-01', 250_000, { starting_balance_flag: true }),
        boeking('pensioen', '2020-02-01', 1_000),
        boeking('hoofd', '2021-03-15', -1_000, { category: 'c-eten' }),
        boeking('hoofd', '2022-01-01', -1_000, { category: 'c-eten' }),
      ]),
      VANDAAG,
    );
    expect(boek.eersteBoeking).toBe('2021-03-15');
  });

  it('kent geen eerste boeking zonder transacties', () => {
    expect(new Boek(wereld([]), VANDAAG).eersteBoeking).toBeNull();
  });
});
