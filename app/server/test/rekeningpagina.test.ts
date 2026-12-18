import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bouwRekeningDetail, bouwRekeningen, nietMeegeteld } from '../src/domein/rekeningpagina';
import { vermogensVerloop } from '../src/domein/verloop';
import type { Omgeving } from '../src/omgeving';
import { boeking, rekening, VANDAAG, wereld } from './hulp';

const NU = new Date('2026-09-30T10:00:00Z');
const omgeving = (extra: Partial<Omgeving> = {}): Omgeving => ({
  naam: null,
  nu: NU,
  laatsteSync: new Date('2026-09-30T05:30:00Z'),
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
  ...extra,
});

const begin = (account: string, datum: string, bedrag: number) =>
  boeking(account, datum, bedrag, { starting_balance_flag: true });

/** Hoofdrekening en buffer bestaan al lang; pensioen en DUO zijn pas op 2026-09-20 toegevoegd. */
const tx = [
  begin('hoofd', '2026-01-01', 100_000),
  boeking('hoofd', '2026-09-05', -2_000, { category: 'c-eten' }),
  begin('buffer', '2026-01-01', 50_000),
  begin('pensioen', '2026-09-20', 900_000),
  begin('duo', '2026-09-20', -400_000),
];
const boek = new Boek(wereld(tx), VANDAAG);
const geladen = new Date('2026-09-30T09:00:00Z');

describe('bouwRekeningen', () => {
  const r = bouwRekeningen(boek, omgeving(), geladen);

  it('zet de rekeningen in groepen, in vaste volgorde, met een totaal per groep', () => {
    expect(r.groepen.map((g) => g.sleutel)).toEqual(['betalen', 'sparen', 'beleggen', 'schulden']);
    const betalen = r.groepen.find((g) => g.sleutel === 'betalen');
    expect(betalen?.naam).toBe('Betalen');
    expect(betalen?.totaal).toBe(98_000);
    // Een betaalrekening uit de indeling staat er ook zonder boekingen, met saldo 0.
    expect(betalen?.rekeningen.map((x) => x.naam)).toEqual(['Hoofdrekening', 'Betaalrekening']);
  });

  it('nettovermogen is bezit min schuld en de som van alle groepen', () => {
    expect(r.netto).toBe(r.bezit - r.schuld);
    expect(r.netto).toBe(r.groepen.reduce((som, g) => som + g.totaal, 0));
    expect(r.netto).toBe(98_000 + 50_000 + 900_000 - 400_000);
  });

  it('zegt wanneer voor het laatst geboekt is, zonder het beginsaldo mee te tellen', () => {
    const hoofd = r.groepen.flatMap((g) => g.rekeningen).find((x) => x.id === 'hoofd');
    expect(hoofd).toMatchObject({ laatsteBoeking: '2026-09-05', aantalBoekingen: 1, buitenBudget: false });
    const pensioen = r.groepen.flatMap((g) => g.rekeningen).find((x) => x.id === 'pensioen');
    expect(pensioen).toMatchObject({ laatsteBoeking: null, aantalBoekingen: 0, buitenBudget: true });
  });

  it('geeft een lijntje voor rekeningen met een week geschiedenis of meer, en anders geen', () => {
    const alle = r.groepen.flatMap((g) => g.rekeningen);
    const hoofd = alle.find((x) => x.id === 'hoofd')?.lijn;
    expect(hoofd).toHaveLength(60);
    expect(hoofd?.at(-1)).toBe(98_000);
    // Voor 5 september: het beginsaldo.
    expect(hoofd?.[0]).toBe(100_000);
    // Pensioen is pas tien dagen oud: kort lijntje, maar wel een.
    expect(alle.find((x) => x.id === 'pensioen')?.lijn).toHaveLength(11);
  });

  it('laat een rekening jonger dan een week zonder lijntje', () => {
    const jong = new Boek(wereld([...tx, begin('betaal', '2026-09-28', 5_000)]), VANDAAG);
    const betaal = bouwRekeningen(jong, omgeving(), geladen)
      .groepen.flatMap((g) => g.rekeningen)
      .find((x) => x.id === 'betaal');
    expect(betaal?.lijn).toBeNull();
  });

  it('toont het nettovermogen alleen vanaf de dag dat alle rekeningen bestonden', () => {
    expect(r.verloop.nettoVanaf).toBe('2026-09-20');
    const netto = r.verloop.netto;
    expect(netto?.punten[0]).toEqual({ d: '2026-09-20', v: 98_000 + 50_000 + 900_000 - 400_000 });
    expect(netto?.punten).toHaveLength(11);
    expect(netto?.nu).toBe(r.netto);
    // De periode "1 jaar" begint op de eerste bekende dag, niet een jaar terug.
    expect(netto?.perioden.find((p) => p.sleutel === '1J')?.vanaf).toBe('2026-09-20');
  });

  it('geeft geen verloop van het nettovermogen als de jongste rekening van vandaag is', () => {
    const nieuw = new Boek(wereld([...tx, begin('betaal', VANDAAG, 1_000)]), VANDAAG);
    const v = bouwRekeningen(nieuw, omgeving(), geladen).verloop;
    expect(v.netto).toBeNull();
    expect(v.nettoVanaf).toBe(VANDAAG);
    // Geld op rekeningen heeft wel een lange geschiedenis.
    expect(v.geld?.punten[0]?.d).toBe('2026-01-01');
  });

  it('heeft het verloop van geld op rekeningen met de geschiedenis van de oudste rekening', () => {
    expect(r.verloop.geld?.punten[0]?.d).toBe('2026-01-01');
    expect(r.verloop.geld?.nu).toBe(98_000 + 50_000);
  });

  it('telt hoeveel rekeningen met de bank zijn vergeleken', () => {
    expect(r.bankControle).toEqual({ gecontroleerd: 0, klopt: 0, wijktAf: 0 });
    const accounts = wereld([]).accounts.map((a) => (a.id === 'hoofd' ? { ...a, balance_current: 98_000 } : a));
    const met = bouwRekeningen(new Boek(wereld(tx, { accounts }), VANDAAG), omgeving(), geladen);
    expect(met.bankControle).toEqual({ gecontroleerd: 1, klopt: 1, wijktAf: 0 });
    const hoofd = met.groepen.flatMap((g) => g.rekeningen).find((x) => x.id === 'hoofd');
    expect(hoofd?.bank).toEqual({ status: 'klopt', bank: 98_000, verschil: 0 });
  });

  it('neemt tijdstip van laden en sync mee', () => {
    expect(r.meta).toEqual({
      vandaag: VANDAAG,
      geladen: '2026-09-30T09:00:00.000Z',
      sync: '2026-09-30T05:30:00.000Z',
    });
    expect(bouwRekeningen(boek, omgeving({ laatsteSync: null }), geladen).meta.sync).toBeNull();
  });
});

describe('vermogensVerloop', () => {
  it('geeft geen verloop en geen datum zonder transacties', () => {
    expect(vermogensVerloop(new Boek(wereld([]), VANDAAG), new Set(['hoofd']))).toEqual({
      verloop: null,
      vanaf: null,
    });
  });

  it('negeert rekeningen zonder transacties bij het bepalen van de eerste complete dag', () => {
    const b = new Boek(wereld([begin('hoofd', '2026-09-01', 1_000)]), VANDAAG);
    const { vanaf } = vermogensVerloop(b, new Set(['hoofd', 'buffer']));
    expect(vanaf).toBe('2026-09-01');
  });

  it('rekent het saldo van oudere rekeningen vanaf hun begin mee, ook vóór de eerste complete dag', () => {
    const b = new Boek(
      wereld([
        begin('hoofd', '2026-01-01', 1_000),
        boeking('hoofd', '2026-09-10', 500, { category: 'c-salaris' }),
        begin('buffer', '2026-09-20', 200),
      ]),
      VANDAAG,
    );
    const { verloop } = vermogensVerloop(b, new Set(['hoofd', 'buffer']));
    expect(verloop?.punten[0]).toEqual({ d: '2026-09-20', v: 1_700 });
    expect(verloop?.nu).toBe(1_700);
  });
});

describe('bouwRekeningDetail', () => {
  it('geeft de rekening met haar eigen verloop sinds de eerste boeking', () => {
    const d = bouwRekeningDetail(boek, omgeving(), geladen, 'hoofd');
    expect(d?.rekening).toMatchObject({ id: 'hoofd', naam: 'Hoofdrekening', saldo: 98_000 });
    expect(d?.verloop?.punten[0]).toEqual({ d: '2026-01-01', v: 100_000 });
    expect(d?.verloop?.nu).toBe(98_000);
  });

  it('kent geen rekening die niet bestaat of die de app nooit toont', () => {
    expect(bouwRekeningDetail(boek, omgeving(), geladen, 'bestaat-niet')).toBeNull();
  });

  it('geeft een rekening zonder boekingen geen verloop maar wel de rekening', () => {
    const d = bouwRekeningDetail(new Boek(wereld([]), VANDAAG), omgeving(), geladen, 'hoofd');
    expect(d?.rekening.saldo).toBe(0);
    expect(d?.verloop).toBeNull();
  });
});

describe('wat niet meetelt in het nettovermogen', () => {
  const snapshot = wereld([
    begin('buffer', '2026-01-01', 10_000),
    begin('weg', '2026-01-01', 2_500),
    begin('pp', '2026-01-01', 700),
  ]);
  snapshot.accounts.push(
    rekening('weg', 'Oude spaar', { closed: true }),
    rekening('pp', 'PayPal', { offbudget: true }),
  );

  it('noemt bewust buiten gehouden posten, verborgen en gesloten rekeningen met een saldo, en posten zonder rekening', () => {
    const lijst = nietMeegeteld(
      new Boek(snapshot, VANDAAG),
      omgeving({
        vermogenBuiten: [
          { naam: 'Vastgoed', waarde: 21_000_000, notitie: 'Schatting. Telt nog niet mee in je nettovermogen.' },
        ],
        vermogenBevestigd: [
          { naam: 'Pensioen', soort: 'bezit', waarde: 2_000_000 },
          { naam: 'Crypto', soort: 'bezit', waarde: 0 },
          { naam: 'Lening oom', soort: 'schuld', waarde: 50_000 },
        ],
      }),
    );
    expect(lijst.map((x) => [x.naam, x.bedrag, x.letOp])).toEqual([
      ['Vastgoed', 21_000_000, false],
      ['Oude spaar', 2_500, true],
      ['PayPal', 700, false],
      ['Crypto', 0, false],
      ['Lening oom', -50_000, true],
    ]);
    expect(lijst[4]?.reden).toMatch(/ontbreekt in je nettovermogen/);
  });

  it('staat ook in de rekeningenpagina, en het nettovermogen blijft de som van de getoonde rekeningen', () => {
    const r = bouwRekeningen(new Boek(snapshot, VANDAAG), omgeving(), NU);
    expect(r.nietMee.map((x) => x.naam)).toEqual(['Oude spaar', 'PayPal']);
    expect(r.netto).toBe(r.groepen.reduce((s, g) => s + g.totaal, 0));
  });
});
