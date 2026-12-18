import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixtureBron } from '../src/bron/fixture';
import { Boek } from '../src/domein/boek';
import { rekeningBeheer } from '../src/domein/rekeningbeheer';
import type { Transaction } from '../src/domein/types';
import { Gegevens } from '../src/gegevens';
import { Schrijver } from '../src/schrijven';
import { Wijzigingslog } from '../src/wijzigingslog';

const NU = new Date('2026-09-30T10:00:00Z');
const DATUM = '2026-09-30';
function vereist<T>(waarde: T | undefined | null): T {
  assert(waarde != null);
  return waarde;
}

class ProefBron extends FixtureBron {
  voegTeller = 0;
  maakTeller = 0;
  faalLezen = false;
  negeerBoeking = false;
  faalNaBoeking = false;
  override async laad() {
    if (this.faalLezen) throw new Error('Lezen tijdelijk mislukt');
    return super.laad();
  }
  override async maakRekening(naam: string, buitenBudget: boolean) {
    this.maakTeller++;
    return super.maakRekening(naam, buitenBudget);
  }
  override async voegBoeking(t: Transaction) {
    this.voegTeller++;
    if (!this.negeerBoeking) await super.voegBoeking(t);
    if (this.faalNaBoeking) this.faalLezen = true;
  }
}

describe('handmatig rekeningbeheer', () => {
  let bron: ProefBron;
  let gegevens: Gegevens;
  let schrijver: Schrijver;
  let log: Wijzigingslog;
  let map: string;
  let pad: string;
  beforeEach(async () => {
    bron = new ProefBron({ vandaag: DATUM, maanden: 2 });
    gegevens = new Gegevens(bron, { nu: () => NU });
    map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-rekeningtest-'));
    pad = path.join(map, 'wijzigingen.jsonl');
    log = new Wijzigingslog(pad, () => NU);
    schrijver = new Schrijver({ bron, gegevens, log, nu: () => NU });
    await gegevens.ververs();
  });
  afterEach(() => fs.rmSync(map, { recursive: true, force: true }));

  const maak = (buitenBudget = true, beginsaldo = 12_345) =>
    schrijver.maakRekening({ naam: 'Handmatige testrekening', buitenBudget, beginsaldo, datum: DATUM });
  const stand = (id: string) => new Boek(vereist(gegevens.huidig).snapshot, DATUM).saldo(id);

  it('maakt binnen budget het beginsaldo met een inkomenscategorie, log en undo', async () => {
    const begin = await bron.laad();
    const gemaakt = await maak(false, -12_345);
    expect(stand(gemaakt.rekeningId)).toBe(-12_345);
    const boeking = vereist(vereist(gegevens.huidig).snapshot.tx.find((t) => t.account === gemaakt.rekeningId));
    expect(boeking.starting_balance_flag).toBe(true);
    expect(boeking.category).toBe('cat-salaris');
    const opnieuw = new Wijzigingslog(pad, () => NU);
    expect(opnieuw.groep(gemaakt.groep ?? '')?.rekening?.boeking).toEqual(boeking);
    const herstart = new Schrijver({ bron, gegevens, log: opnieuw, nu: () => NU });
    expect((await herstart.terugdraaien(gemaakt.groep ?? '')).teruggedraaid).toBe(1);
    expect(await bron.laad()).toEqual(begin);
    expect(new Wijzigingslog(pad).groep(gemaakt.groep ?? '')?.teruggedraaid).not.toBeNull();
  });

  it('ondersteunt historische beginsaldi en naam wijzigen zonder categorieën of regels te wijzigen', async () => {
    const begin = await bron.laad();
    const gemaakt = await schrijver.maakRekening({
      naam: 'Historie',
      buitenBudget: true,
      beginsaldo: 400,
      datum: '2026-08-01',
    });
    const hernoemd = await schrijver.wijzigRekeningNaam(gemaakt.rekeningId, '  Nieuwe naam  ');
    expect(vereist(gegevens.huidig).snapshot.accounts.find((a) => a.id === gemaakt.rekeningId)?.name).toBe(
      'Nieuwe naam',
    );
    expect(await schrijver.wijzigRekeningNaam(gemaakt.rekeningId, 'Nieuwe naam')).toEqual({
      groep: null,
      rekeningId: gemaakt.rekeningId,
      aantal: 0,
    });
    await schrijver.terugdraaien(hernoemd.groep ?? '');
    await schrijver.terugdraaien(gemaakt.groep ?? '');
    expect(await bron.laad()).toEqual(begin);
  });

  it('wijzigt het saldo tot en met de gekozen datum en behoudt latere boekingen', async () => {
    const gemaakt = await schrijver.maakRekening({
      naam: 'Historie',
      buitenBudget: true,
      beginsaldo: 400,
      datum: '2026-08-01',
    });
    const later: Transaction = {
      id: 'latere-boeking',
      account: gemaakt.rekeningId,
      date: DATUM,
      amount: 50,
      is_parent: false,
      starting_balance_flag: false,
    };
    await bron.voegBoeking(later);
    const bijgewerkt = await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: -100, datum: '2026-09-01' });
    expect(stand(gemaakt.rekeningId)).toBe(-50);
    expect(log.groep(bijgewerkt.groep ?? '')?.rekening?.boeking?.amount).toBe(-500);
    expect((await schrijver.terugdraaien(bijgewerkt.groep ?? '')).teruggedraaid).toBe(1);
    expect(stand(gemaakt.rekeningId)).toBe(450);
    expect(vereist(gegevens.huidig).snapshot.tx.find((t) => t.id === later.id)).toEqual(later);
  });

  it('een gelijk saldo doet geen write en maakt geen loggroep', async () => {
    const gemaakt = await maak();
    const teller = bron.voegTeller;
    expect(await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 12_345, datum: DATUM })).toEqual({
      groep: null,
      rekeningId: gemaakt.rekeningId,
      aantal: 0,
    });
    expect(bron.voegTeller).toBe(teller);
  });

  it.each([
    { datum: '2026-02-30' },
    { datum: '2027-01-01' },
    { naam: '  ' },
    { naam: 'a'.repeat(81) },
    { beginsaldo: 1.5 },
    { beginsaldo: Number.MAX_SAFE_INTEGER + 1 },
  ])('weigert ongeldige invoer vóór een write: %j', async (wijziging) => {
    await expect(
      schrijver.maakRekening({ naam: 'Test', buitenBudget: true, beginsaldo: 0, datum: DATUM, ...wijziging }),
    ).rejects.toMatchObject({ status: 400 });
    expect(bron.maakTeller).toBe(0);
  });

  it('weigert bestaande en vaste namen vóór een write', async () => {
    await expect(
      schrijver.maakRekening({ naam: 'Hoofdrekening', buitenBudget: false, beginsaldo: 0, datum: DATUM }),
    ).rejects.toMatchObject({ status: 409 });
    const gemaakt = await maak();
    await expect(schrijver.wijzigRekeningNaam(gemaakt.rekeningId, 'Creditcard')).rejects.toMatchObject({ status: 409 });
    await expect(schrijver.wijzigRekeningNaam('rek-buffer', 'Nieuwe buffer')).rejects.toMatchObject({ status: 409 });
  });

  it('weigert gekoppelde rekeningen, ook wanneer een koppeling geen banksaldo heeft', async () => {
    const snapshot = vereist(gegevens.huidig).snapshot;
    const a = vereist(snapshot.accounts.find((a) => a.id === 'rek-paypal'));
    a.balance_current = null;
    expect(rekeningBeheer(new Boek(snapshot, DATUM), a)).toEqual({ naam: false, stand: false, sluiten: false });
    for (const opdracht of [
      schrijver.wijzigRekeningNaam('rek-paypal', 'Ander'),
      schrijver.werkRekeningStandBij('rek-paypal', { saldo: 0, datum: DATUM }),
      schrijver.sluitRekening('rek-paypal'),
    ]) {
      await expect(opdracht).rejects.toMatchObject({ status: 409 });
    }
  });

  it('weigert stand bijwerken binnen budget en toekomst-/ongeldige datums', async () => {
    const gemaakt = await maak(false);
    await expect(schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum: DATUM })).rejects.toMatchObject({
      status: 409,
    });
    const teller = bron.voegTeller;
    await expect(schrijver.werkRekeningStandBij('rek-duo', { saldo: 0, datum: '2026-02-30' })).rejects.toMatchObject({
      status: 400,
    });
    await expect(schrijver.werkRekeningStandBij('rek-duo', { saldo: 0, datum: '2026-10-01' })).rejects.toMatchObject({
      status: 400,
    });
    expect(bron.voegTeller).toBe(teller);
  });

  it('sluit alleen met saldo nul, bewaart lege rekening en heropent via undo', async () => {
    const gemaakt = await maak(true, 0);
    const gesloten = await schrijver.sluitRekening(gemaakt.rekeningId);
    expect(vereist(gegevens.huidig).snapshot.accounts.find((a) => a.id === gemaakt.rekeningId)?.closed).toBe(true);
    await schrijver.terugdraaien(gesloten.groep ?? '');
    expect(vereist(gegevens.huidig).snapshot.accounts.find((a) => a.id === gemaakt.rekeningId)?.closed).toBe(false);
    const t: Transaction = {
      id: 'toekomst',
      account: gemaakt.rekeningId,
      date: '2026-10-01',
      amount: 0,
      is_parent: false,
      starting_balance_flag: false,
    };
    await bron.voegBoeking(t);
    await expect(schrijver.sluitRekening(gemaakt.rekeningId)).rejects.toMatchObject({ status: 409 });
    await bron.verwijderBoeking(t.id);
    await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 1, datum: DATUM });
    await expect(schrijver.sluitRekening(gemaakt.rekeningId)).rejects.toMatchObject({ status: 409 });
  });

  it('undo verwijdert geen nieuwe rekening waarop inmiddels is geboekt', async () => {
    const gemaakt = await maak();
    await bron.voegBoeking({
      id: 'later',
      account: gemaakt.rekeningId,
      date: DATUM,
      amount: 100,
      is_parent: false,
      starting_balance_flag: false,
    });
    expect(await schrijver.terugdraaien(gemaakt.groep ?? '')).toEqual({
      teruggedraaid: 0,
      overgeslagen: 1,
      regelVerwijderd: false,
    });
    expect(stand(gemaakt.rekeningId)).toBe(12_445);
    await expect(schrijver.terugdraaien(gemaakt.groep ?? '')).rejects.toMatchObject({ status: 409 });
  });

  it('undo behoudt rekening en transfer-betaler wanneer een andere rekening daarnaar verwijst', async () => {
    const gemaakt = await maak(true, 0);
    const snapshot = await bron.laad();
    const payee = vereist(snapshot.payees.find((p) => p.transfer_acct === gemaakt.rekeningId));
    await bron.voegBoeking({
      id: 'extern-ref',
      account: 'rek-buffer',
      date: DATUM,
      amount: -100,
      payee: payee.id,
      is_parent: false,
      starting_balance_flag: false,
    });
    expect((await schrijver.terugdraaien(gemaakt.groep ?? '')).overgeslagen).toBe(1);
    expect((await bron.laad()).payees.find((p) => p.id === payee.id)).toEqual(payee);
  });

  it('undo behoudt een later aangepaste correctie op bedrag, datum of notitie', async () => {
    const gemaakt = await maak();
    const bijgewerkt = await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum: DATUM });
    const correctie = vereist(log.groep(bijgewerkt.groep ?? '')?.rekening?.boeking);
    await bron.verwijderBoeking(correctie.id);
    await bron.voegBoeking({ ...correctie, notes: 'Later zelf aangepast' });
    expect((await schrijver.terugdraaien(bijgewerkt.groep ?? '')).overgeslagen).toBe(1);
    expect(vereist(gegevens.huidig).snapshot.tx.find((t) => t.id === correctie.id)?.notes).toBe('Later zelf aangepast');
  });

  it('undo overschrijft een later gekozen rekeningnaam niet', async () => {
    const gemaakt = await maak();
    const hernoemd = await schrijver.wijzigRekeningNaam(gemaakt.rekeningId, 'Naam via app');
    await bron.wijzigRekening(gemaakt.rekeningId, { name: 'Zelf gekozen' });
    expect((await schrijver.terugdraaien(hernoemd.groep ?? '')).overgeslagen).toBe(1);
    expect(vereist(gegevens.huidig).snapshot.accounts.find((a) => a.id === gemaakt.rekeningId)?.name).toBe(
      'Zelf gekozen',
    );
  });

  it('verifieert write-resultaat en logt geen onjuist succes', async () => {
    const gemaakt = await maak();
    bron.negeerBoeking = true;
    await expect(schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum: DATUM })).rejects.toMatchObject({
      status: 502,
    });
    expect(log.recent(20)).toHaveLength(2);
    expect(stand(gemaakt.rekeningId)).toBe(12_345);
  });

  it('een mislukte fresh read doet geen write; een retry maakt geen dubbele rekening', async () => {
    bron.faalLezen = true;
    await expect(maak()).rejects.toThrow('Lezen tijdelijk mislukt');
    expect(bron.maakTeller).toBe(0);
    bron.faalLezen = false;
    await maak();
    await expect(maak()).rejects.toMatchObject({ status: 409 });
    expect(bron.maakTeller).toBe(1);
  });

  it('weigert een diskfout voordat de eerste Actual-write begint', async () => {
    const begin = await bron.laad();
    fs.mkdirSync(pad);
    await expect(maak()).rejects.toMatchObject({ status: 503 });
    expect(bron.maakTeller).toBe(0);
    expect(bron.voegTeller).toBe(0);
    expect(await bron.laad()).toEqual(begin);
  });

  it('startup met onleesbaar log laat nieuwe writes niet toe', async () => {
    fs.writeFileSync(pad, '{half\n');
    const beschadigd = new Wijzigingslog(pad, () => NU);
    const nieuweSchrijver = new Schrijver({ bron, gegevens, log: beschadigd, nu: () => NU });
    await expect(
      nieuweSchrijver.maakRekening({ naam: 'Test', buitenBudget: true, beginsaldo: 0, datum: DATUM }),
    ).rejects.toMatchObject({ status: 503 });
    expect(bron.maakTeller).toBe(0);
    expect(beschadigd.problemen).toHaveLength(1);
  });

  it('een read-failure na create+write bewaart het echte id en blijft na herstart terug te draaien', async () => {
    const begin = await bron.laad();
    bron.faalNaBoeking = true;
    await expect(maak()).rejects.toThrow('Lezen tijdelijk mislukt');
    const opnieuw = new Wijzigingslog(pad, () => NU);
    const poging = vereist(opnieuw.recent(1)[0]);
    expect(poging.rekening?.na.id).not.toMatch(/^nieuw:/);
    expect(poging.rekening?.boeking?.id).toBeDefined();
    bron.faalLezen = false;
    bron.faalNaBoeking = false;
    const herstart = new Schrijver({ bron, gegevens, log: opnieuw, nu: () => NU });
    expect((await herstart.terugdraaien(poging.id)).teruggedraaid).toBe(1);
    expect(await bron.laad()).toEqual(begin);
  });

  it('een read-failure na standupdate blijft na herstart terug te draaien', async () => {
    const gemaakt = await maak();
    bron.faalNaBoeking = true;
    await expect(schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum: DATUM })).rejects.toThrow(
      'Lezen tijdelijk mislukt',
    );
    const opnieuw = new Wijzigingslog(pad, () => NU);
    const poging = vereist(opnieuw.recent(20).find((g) => g.rekening?.soort === 'stand'));
    bron.faalLezen = false;
    bron.faalNaBoeking = false;
    const herstart = new Schrijver({ bron, gegevens, log: opnieuw, nu: () => NU });
    expect((await herstart.terugdraaien(poging.id)).teruggedraaid).toBe(1);
    expect(stand(gemaakt.rekeningId)).toBe(12_345);
  });

  it('resolve-failure blijft zichtbaar en verwijdert geen rekening op alleen een overeenkomende naam', async () => {
    vi.spyOn(log, 'bevestigRekening').mockImplementationOnce(() => {
      throw new Error('Disk vol tijdens resolve');
    });
    await expect(maak()).rejects.toThrow('Disk vol tijdens resolve');
    const opnieuw = new Wijzigingslog(pad, () => NU);
    const poging = vereist(opnieuw.recent(1)[0]);
    expect(poging.rekening?.na.id).toMatch(/^nieuw:/);
    const herstart = new Schrijver({ bron, gegevens, log: opnieuw, nu: () => NU });
    expect(herstart.wijzigingen(1).groepen[0]?.omschrijving).toContain('handmatige controle vereist');
    await expect(herstart.terugdraaien(poging.id)).rejects.toMatchObject({ status: 409 });
    expect(opnieuw.groep(poging.id)?.teruggedraaid).toBeNull();
    expect((await bron.laad()).accounts.some((a) => a.name === 'Handmatige testrekening')).toBe(true);
  });

  it('stand-undo behoudt een later gewijzigde rekeningnaam', async () => {
    const gemaakt = await maak();
    const bijgewerkt = await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum: DATUM });
    await bron.wijzigRekening(gemaakt.rekeningId, { name: 'Zelf hernoemd' });
    expect((await schrijver.terugdraaien(bijgewerkt.groep ?? '')).teruggedraaid).toBe(1);
    expect(stand(gemaakt.rekeningId)).toBe(12_345);
    expect(vereist(gegevens.huidig).snapshot.accounts.find((a) => a.id === gemaakt.rekeningId)?.name).toBe(
      'Zelf hernoemd',
    );
  });
});
