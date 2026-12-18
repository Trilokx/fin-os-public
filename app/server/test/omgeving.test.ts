import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STANDAARD_INDELING } from '../src/domein/indeling';
import {
  backupTijd,
  centenUitTekst,
  laadOmgeving,
  parseBackupMac,
  parseCsv,
  parseKetenFout,
  parseTijdstip,
} from '../src/omgeving';

describe('parseCsv', () => {
  it('leest een puntkomma-bestand met kopregel, BOM en Windows-regeleinden', () => {
    const tekst = '﻿naam;bedrag\r\nA;1\r\n\r\nB;2\r\n';
    expect(parseCsv(tekst)).toEqual([
      { naam: 'A', bedrag: '1' },
      { naam: 'B', bedrag: '2' },
    ]);
  });

  it('geeft niets voor een leeg bestand', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n  \n')).toEqual([]);
  });

  it('vult ontbrekende velden aan met een lege tekst', () => {
    expect(parseCsv('a;b;c\n1;2')).toEqual([{ a: '1', b: '2', c: '' }]);
  });
});

describe('centenUitTekst', () => {
  it('leest Nederlandse bedragen', () => {
    expect(centenUitTekst('1.234,56')).toBe(123_456);
    expect(centenUitTekst('2500,45')).toBe(250_045);
    expect(centenUitTekst('-12,5')).toBe(-1_250);
    expect(centenUitTekst('  7 ')).toBe(700);
  });

  it('geeft null bij leeg of onleesbaar, geen 0', () => {
    expect(centenUitTekst('')).toBeNull();
    expect(centenUitTekst('abc')).toBeNull();
  });
});

describe('parseTijdstip', () => {
  it('leest een tijdstip met zeven decimalen, zoals de keten het schrijft', () => {
    const d = parseTijdstip('2026-09-29T16:53:58.4230309+02:00');
    expect(d?.toISOString()).toBe('2026-09-29T14:53:58.423Z');
  });

  it('geeft null bij onzin', () => {
    expect(parseTijdstip('gisteren')).toBeNull();
  });
});

describe('parseKetenFout', () => {
  it('leest de laatste regel met tijdstip en stappen', () => {
    const tekst =
      '2026-09-29T16:46:38.9348005+02:00 | exitcode 1\n' +
      '2026-09-30T08:41:04.0782435+02:00 | exitcode 1 | backup-mac=1\n' +
      '2026-09-30T09:41:41.7680551+02:00 | exitcode 1 | bank-sync=1, backup-mac=1\n';
    const r = parseKetenFout(tekst);
    expect(r?.tijdstip.toISOString()).toBe('2026-09-30T07:41:41.768Z');
    expect(r?.stappen).toEqual(['bank-sync', 'backup-mac']);
  });

  it('accepteert oudere regels zonder stappen', () => {
    expect(parseKetenFout('2026-09-28T19:58:12.6622256+02:00 | exitcode 1\n')?.stappen).toEqual([]);
  });

  it('geeft null bij een leeg bestand of onleesbaar tijdstip', () => {
    expect(parseKetenFout('')).toBeNull();
    expect(parseKetenFout('\n \n')).toBeNull();
    expect(parseKetenFout('gisteren | exitcode 1')).toBeNull();
  });
});

describe('laadOmgeving', () => {
  let map: string;
  const configDir = () => path.join(map, 'config');
  const auditDir = () => path.join(map, 'audit');
  const schrijf = (dir: string, naam: string, tekst: string) => fs.writeFileSync(path.join(dir, naam), tekst);
  const laad = () =>
    laadOmgeving({
      configDir: configDir(),
      auditDir: auditDir(),
      nu: new Date('2026-09-30T10:00:00Z'),
      indeling: STANDAARD_INDELING,
      naam: 'Demo',
    });

  beforeEach(() => {
    map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-omgeving-'));
    fs.mkdirSync(configDir());
    fs.mkdirSync(auditDir());
  });
  afterEach(() => fs.rmSync(map, { recursive: true, force: true }));

  it('kent alles als onbekend zolang er geen bestanden zijn', () => {
    expect(laad()).toEqual({
      naam: 'Demo',
      nu: new Date('2026-09-30T10:00:00Z'),
      laatsteSync: null,
      creditcardTot: null,
      bankVerval: null,
      payPalZonderWinkel: null,
      controle: null,
      ketenFout: null,
      vermogenBuiten: [],
      vermogenBevestigd: [],
      bankKoppelingen: [],
      backupLokaal: null,
      backupMac: null,
      problemen: [],
    });
  });

  describe('mislukte keten', () => {
    const fouten = '2026-09-30T09:41:41.7680551+02:00 | exitcode 1 | bank-sync=1\n';

    it('meldt een fout als er nog geen geslaagde keten is geweest', () => {
      schrijf(auditDir(), 'keten-fouten.log', fouten);
      expect(laad().ketenFout?.stappen).toEqual(['bank-sync']);
    });

    it('meldt een fout die nieuwer is dan de laatste geslaagde keten', () => {
      schrijf(auditDir(), 'laatste-sync.txt', '2026-09-29T16:53:58.4230309+02:00');
      schrijf(auditDir(), 'keten-fouten.log', fouten);
      expect(laad().ketenFout).not.toBeNull();
    });

    it('zwijgt over een fout van vóór de laatste geslaagde keten: daarna ging het goed', () => {
      schrijf(auditDir(), 'laatste-sync.txt', '2026-09-30T10:45:00.0000000+02:00');
      schrijf(auditDir(), 'keten-fouten.log', fouten);
      expect(laad().ketenFout).toBeNull();
    });
  });

  it('leest de synchronisatie- en controlestatus', () => {
    schrijf(auditDir(), 'laatste-sync.txt', '2026-09-29T16:53:58.4230309+02:00\n');
    schrijf(
      auditDir(),
      'bronstatus.csv',
      'rekening;bron;laatste_poging;laatste_succes;dekking_tot;status;fout;toestemmingsverval;vervalmelding;aandacht\n' +
        'Hoofdrekening;Enable Banking;x;x;2026-09-29;ok;;;;\n' +
        'Creditcard;Bankexport;x;x;2026-09-20;ok;;;;\n',
    );
    schrijf(
      auditDir(),
      'aandachtspunten.csv',
      'datum;bron;omschrijving;richting;bedrag;subcategorie\n2026-09-01;PayPal;A;uit;12.34;\n2026-09-02;PayPal;B;uit;7.66;\n',
    );
    schrijf(auditDir(), 'overzicht-controle.csv', 'controle;onderwerp;detail\nalles;in orde;x\n');
    const o = laad();
    expect(o.laatsteSync?.toISOString()).toBe('2026-09-29T14:53:58.423Z');
    expect(o.creditcardTot).toBe('2026-09-20');
    expect(o.payPalZonderWinkel).toEqual({ aantal: 2, totaal: 2_000 });
    expect(o.controle).toEqual({ afwijkingen: 0 });
    expect(o.problemen).toEqual([]);
  });

  it('telt de afwijkingen van de controle', () => {
    schrijf(auditDir(), 'overzicht-controle.csv', 'controle;onderwerp;detail\nsaldo;Buffer;x\napp;nettovermogen;y\n');
    expect(laad().controle).toEqual({ afwijkingen: 2 });
  });

  it('neemt de vroegste vervaldatum van de bankkoppelingen, met datum of tijdstip', () => {
    schrijf(
      configDir(),
      'enablebanking-sessies.csv',
      'bron;account_id;session_id;valid_until;verified_at\nING;a;s1;2026-12-25T10:00:00.000Z;x\nPayPal;b;s2;2026-12-24;x\n',
    );
    expect(laad().bankVerval).toBe('2026-12-24');
    expect(laad().bankKoppelingen).toEqual([
      { bron: 'ING', rekeningen: 1, geldigTot: '2026-12-25' },
      { bron: 'PayPal', rekeningen: 1, geldigTot: '2026-12-24' },
    ]);
  });

  it('vindt de nieuwste lokale back-up en de laatste geverifieerde op de Mac', () => {
    fs.mkdirSync(path.join(auditDir(), 'backup-20260929-163145'));
    fs.mkdirSync(path.join(auditDir(), 'backup-20260930-073347'));
    fs.mkdirSync(path.join(auditDir(), 'backup-oud'));
    schrijf(
      auditDir(),
      'backup-mac.log',
      '2026-09-30T07:34:26 | backup-20260930-073347 | f.enc | sha256 x | geverifieerd (integriteit ok) | op de Mac: 9' +
        String.fromCharCode(10),
    );
    const o = laad();
    expect(o.backupLokaal).toBe('2026-09-30T07:33');
    expect(o.backupMac).toEqual({ tijd: '2026-09-30T07:34', laatsteGoed: true });
  });

  it('zet bezittingen die nog niet bevestigd zijn buiten het vermogen, en meldt een onleesbaar bedrag', () => {
    schrijf(
      configDir(),
      'vermogen.csv',
      'post;soort;waarde;peildatum;bevestigd;bron\n' +
        'Vastgoed;bezit;210.000,00;2026-01-01;Nee;Schatting. Nog niet opgeleverd.\n' +
        'Pensioen;bezit;24.500,00;2026-09-01;Ja;Uitkering.\n' +
        'Kapot;bezit;abc;2026-01-01;Nee;x\n',
    );
    const o = laad();
    expect(o.vermogenBuiten).toEqual([
      { naam: 'Vastgoed', waarde: 21_000_000, notitie: 'Schatting. Telt nog niet mee in je nettovermogen.' },
    ]);
    expect(o.problemen).toEqual(['vermogen.csv: waarde van "Kapot" is onleesbaar']);
    expect(o.vermogenBevestigd).toEqual([{ naam: 'Pensioen', soort: 'bezit', waarde: 2_450_000 }]);
  });

  it('meldt een tijdstip dat niet te lezen is', () => {
    schrijf(auditDir(), 'laatste-sync.txt', 'ergens vorige week');
    const o = laad();
    expect(o.laatsteSync).toBeNull();
    expect(o.problemen).toEqual(['laatste-sync.txt: geen geldig tijdstip']);
  });
});

describe('back-uptijden', () => {
  it('leest de mapnaam van een back-up', () => {
    expect(backupTijd('backup-20261001-073347')).toBe('2026-10-01T07:33');
    expect(backupTijd('backup-mac.log')).toBeNull();
  });

  it('onthoudt dat een poging na de laatste geverifieerde mislukte, en negeert regels zonder tijdstip', () => {
    const log = [
      'kop zonder tijd',
      '2026-09-30T10:09:32 | herstel x.enc | integriteit ok | ok',
      '2026-09-30T10:15:41 | backup-1 | x.enc | sha256 a | geverifieerd (integriteit ok) | op de Mac: 9',
      '2026-10-01T07:34:26 | backup-2 | mislukt: Mac niet bereikbaar',
    ].join(String.fromCharCode(10));
    expect(parseBackupMac(log)).toEqual({ tijd: '2026-09-30T10:15', laatsteGoed: false });
    expect(parseBackupMac('')).toBeNull();
  });
});
