import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bepaalGezondheid } from '../src/domein/gezondheid';
import type { Omgeving } from '../src/omgeving';
import { boeking, rekening, wereld } from './hulp';

const VANDAAG = '2026-09-30';
const NU = new Date('2026-09-30T10:00:00Z');

const gezond: Omgeving = {
  naam: null,
  nu: NU,
  laatsteSync: new Date(NU.getTime() - 2 * 3_600_000),
  creditcardTot: '2026-09-29',
  bankVerval: '2026-12-25',
  payPalZonderWinkel: { aantal: 0, totaal: 0 },
  controle: { afwijkingen: 0 },
  ketenFout: null,
  vermogenBuiten: [],
  vermogenBevestigd: [],
  bankKoppelingen: [{ bron: 'ING', rekeningen: 2, geldigTot: '2026-12-25' }],
  backupLokaal: '2026-09-30T07:33',
  backupMac: { tijd: '2026-09-30T07:34', laatsteGoed: true },
  problemen: [],
};

const ingedeeld = [boeking('hoofd', '2026-09-10', -1_000, { category: 'c-eten' })];

const gezondheid = (
  o: Partial<Omgeving> = {},
  extra: { tx?: ReturnType<typeof boeking>[]; ladenFout?: string | null; log?: string[]; kapot?: boolean } = {},
) => {
  const snapshot = wereld(extra.tx ?? ingedeeld);
  return bepaalGezondheid({
    boek: new Boek(snapshot, VANDAAG),
    omgeving: { ...gezond, ...o },
    geladen: NU,
    ladenFout: extra.ladenFout ?? null,
    logProblemen: extra.log ?? [],
    appBestanden: [
      { naam: 'doelen.json', probleem: extra.kapot ? 'De doelen zijn niet te lezen: kapot' : null },
      { naam: 'terugkerend.json', probleem: null },
    ],
    regels: { totaal: 3, nietRecent: 1, ongeldig: 0, nietBeoordeelbaar: 0 },
  });
};
const status = (g: ReturnType<typeof gezondheid>) => Object.fromEntries(g.controles.map((c) => [c.sleutel, c.status]));

describe('datagezondheid', () => {
  it('toont in een gezonde situatie elke controle als goed, ook wat niets te melden heeft', () => {
    const g = gezondheid();
    expect(status(g)).toEqual({
      laden: 'goed',
      sync: 'goed',
      keten: 'goed',
      controle: 'goed',
      'bank-saldo': 'onbekend',
      creditcard: 'goed',
      'zonder-categorie': 'goed',
      paypal: 'goed',
      vermogen: 'goed',
      regels: 'goed',
      'koppeling-ing': 'goed',
      wijzigingslog: 'goed',
      'app-bestanden': 'goed',
      config: 'goed',
      'backup-lokaal': 'goed',
      'backup-mac': 'goed',
    });
    expect(g.samenvatting).toEqual({ goed: 15, letOp: 0, fout: 0, onbekend: 1 });
    expect(g.controles.find((c) => c.sleutel === 'regels')?.tekst).toBe(
      '3 regels in Actual. 1 raakte het afgelopen jaar niets; zie Instellingen > Regels.',
    );
    expect(g.controles.find((c) => c.sleutel === 'koppeling-ing')?.tekst).toBe(
      'Toestemming tot 25 december 2026 (nog 86 dagen).',
    );
    expect(g.controles.find((c) => c.sleutel === 'backup-mac')?.tekst).toMatch(/30 september 2026 om 07:34/);
  });

  it('wordt let-op of fout zodra iets achterloopt, verloopt of onleesbaar is', () => {
    const g = gezondheid(
      {
        laatsteSync: new Date(NU.getTime() - 3 * 24 * 3_600_000),
        ketenFout: { tijdstip: NU, stappen: ['bank-sync'] },
        controle: { afwijkingen: 2 },
        creditcardTot: '2026-08-01',
        bankKoppelingen: [
          { bron: 'ING', rekeningen: 2, geldigTot: '2026-10-05' },
          { bron: 'PayPal', rekeningen: 1, geldigTot: '2026-09-01' },
        ],
        backupLokaal: '2026-09-20T07:33',
        backupMac: { tijd: '2026-09-30T07:34', laatsteGoed: false },
        problemen: ['vermogen.csv: waarde van "x" is onleesbaar'],
        vermogenBevestigd: [{ naam: 'Lening oom', soort: 'schuld', waarde: 50_000 }],
      },
      {
        tx: [boeking('hoofd', '2026-09-10', -1_000)],
        ladenFout: 'geen verbinding',
        log: ['regel 3 van het wijzigingslog is onleesbaar'],
        kapot: true,
      },
    );
    expect(status(g)).toMatchObject({
      laden: 'fout',
      sync: 'let-op',
      keten: 'let-op',
      controle: 'let-op',
      creditcard: 'let-op',
      'zonder-categorie': 'let-op',
      vermogen: 'let-op',
      'koppeling-ing': 'let-op',
      'koppeling-paypal': 'fout',
      wijzigingslog: 'fout',
      'app-bestanden': 'fout',
      config: 'let-op',
      'backup-lokaal': 'let-op',
      'backup-mac': 'let-op',
    });
    expect(g.controles.find((c) => c.sleutel === 'keten')?.tekst).toMatch(/de bank-sync/);
    expect(g.controles.find((c) => c.sleutel === 'vermogen')?.tekst).toMatch(/Lening oom/);
  });

  it('vergelijkt met de bank als er een banksaldo is', () => {
    const snapshot = wereld([boeking('hoofd', '2026-09-10', 5_000)]);
    snapshot.accounts = snapshot.accounts.map((a) => (a.id === 'hoofd' ? { ...a, balance_current: 5_000 } : a));
    const g = bepaalGezondheid({
      boek: new Boek(snapshot, VANDAAG),
      omgeving: gezond,
      geladen: NU,
      ladenFout: null,
      logProblemen: [],
      appBestanden: [],
      regels: null,
    });
    expect(g.controles.find((c) => c.sleutel === 'bank-saldo')).toMatchObject({ status: 'goed' });
    snapshot.accounts.push(rekening('x', 'Extra', { balance_current: 1 }));
    const af = bepaalGezondheid({
      boek: new Boek(snapshot, VANDAAG),
      omgeving: gezond,
      geladen: NU,
      ladenFout: null,
      logProblemen: [],
      appBestanden: [],
      regels: null,
    });
    expect(af.controles.find((c) => c.sleutel === 'bank-saldo')).toMatchObject({
      status: 'let-op',
      tekst: 'Wijkt af: Extra.',
    });
  });

  it('zegt eerlijk wat onbekend is', () => {
    const g = gezondheid({
      laatsteSync: null,
      controle: null,
      creditcardTot: null,
      payPalZonderWinkel: null,
      bankKoppelingen: [],
      backupLokaal: null,
      backupMac: null,
    });
    expect(status(g)).toMatchObject({
      sync: 'let-op',
      keten: 'onbekend',
      controle: 'onbekend',
      creditcard: 'onbekend',
      koppeling: 'onbekend',
      'backup-lokaal': 'onbekend',
      'backup-mac': 'onbekend',
    });
    expect(status(g).paypal).toBeUndefined();
  });
});
