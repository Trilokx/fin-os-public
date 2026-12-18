import type { TransactieVraag } from '@finos/shared';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import {
  bedragUitTekst,
  indexVan,
  maakRij,
  normaliseer,
  OngeldigeCursor,
  TransactieIndex,
} from '../src/domein/transacties';
import type { Transaction } from '../src/domein/types';
import { betaler, boeking, overboeking, rekening, VANDAAG, wereld } from './hulp';

const basis = wereld([]);

const bouw = (tx: Transaction[], extra: Parameters<typeof wereld>[1] = {}) =>
  new Boek(
    wereld(tx, {
      payees: [...basis.payees, betaler('p-bakker', ''), betaler('p-cafe', 'Café Zuid'), betaler('p-shop', 'Bol.com')],
      ...extra,
    }),
    VANDAAG,
  );

const zoek = (b: Boek, v: TransactieVraag = {}) => new TransactieIndex(b).zoek(v);
const ids = (r: ReturnType<typeof zoek>) => r.rijen.map((x) => x.id);

describe('maakRij', () => {
  it('toont de naam van de betaler, de bankomschrijving als aanvulling en de categorie met groep', () => {
    const t = boeking('hoofd', '2026-09-10', -1_234, {
      payee: 'p-ah',
      imported_payee: 'ALBERT HEIJN 1234 AMSTERDAM NLD',
      category: 'c-eten',
      notes: ' voor het weekend ',
    });
    expect(maakRij(bouw([t]), t)).toEqual({
      id: t.id,
      datum: '2026-09-10',
      rekeningId: 'hoofd',
      rekening: 'Hoofdrekening',
      bedrag: -1_234,
      naam: 'Albert Heijn',
      bank: 'ALBERT HEIJN 1234 AMSTERDAM NLD',
      omschrijving: null,
      banktekst: null,
      notitie: 'voor het weekend',
      categorieId: 'c-eten',
      categorie: 'Boodschappen',
      groep: 'Vast',
      soort: 'uit',
      overboeking: null,
      splitsing: null,
      indeelbaar: true,
      eenmalig: false,
      sleutel: 'ALBERT HEIJN',
      herkomst: null,
      nietMeetellen: false,
      logo: 'albertheijn',
    });
  });

  it('zegt wat een categorie kan krijgen en waarmee een regel de winkel terugvindt', () => {
    const [uit] = overboeking('hoofd', 'buffer', '2026-09-10', 5_000);
    const begin = boeking('hoofd', '2026-01-01', 10_000, { starting_balance_flag: true });
    const pensioen = boeking('pensioen', '2026-09-10', 500, { imported_payee: 'RENTE PENSIOEN' });
    const kaart = boeking('kaart', '2026-09-10', -900, { imported_payee: 'CCV*Kalok ROTTERDAM NLD' });
    const zonder = boeking('hoofd', '2026-09-11', -100, { imported_payee: null });
    const b = bouw([uit, begin, pensioen, kaart, zonder]);
    expect(maakRij(b, uit)).toMatchObject({ indeelbaar: false });
    expect(maakRij(b, begin)).toMatchObject({ indeelbaar: false });
    expect(maakRij(b, pensioen)).toMatchObject({ indeelbaar: false, sleutel: 'RENTE PENSIOEN' });
    expect(maakRij(b, kaart)).toMatchObject({ indeelbaar: true, sleutel: 'Kalok' });
    expect(maakRij(b, zonder)).toMatchObject({ indeelbaar: true, sleutel: null });
  });

  it('maakt een naam uit de bankomschrijving als er geen betaler is', () => {
    const t = boeking('hoofd', '2026-09-10', -500, {
      payee: null,
      imported_payee: 'BAKKERIJ DE GRAAF 5521 UTRECHT NLD',
    });
    const rij = maakRij(bouw([t]), t);
    expect(rij.naam).toBe('Bakkerij De Graaf');
    expect(rij.bank).toBe('BAKKERIJ DE GRAAF 5521 UTRECHT NLD');
    expect(rij.soort).toBe('geen');
    expect(rij.categorieId).toBeNull();
  });

  it('scheidt de tekst van de bank van je eigen notitie, en houdt de lijst leesbaar', () => {
    const pin = boeking('hoofd', '2026-09-10', -459, {
      payee: 'p-ah',
      imported_payee: 'Albert Heijn 1079',
      notes: 'Albert Heijn 1079 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: 10-09-2026 Tijd: 09:58 Apple Pay',
      category: 'c-eten',
    });
    const b = bouw([pin]);
    const rij = maakRij(b, pin);
    expect(rij.omschrijving).toBe('Pinbetaling (Apple Pay)');
    expect(rij.banktekst).toContain('Kaartnr: 4556');
    // De tekst van de bank is geen notitie van jou.
    expect(rij.notitie).toBeNull();
    // De naam van de betaler krijgt dezelfde opschoning als een bankomschrijving: zonder filiaalnummer.
    expect(rij.naam).toBe('Albert Heijn');
    expect(rij.bank).toBe('Albert Heijn 1079');
  });

  it('toont bij een overboeking geen tegenpartij als aanvulling: de naam zegt al van wie naar wie', () => {
    const t = boeking('hoofd', '2026-09-10', -5_000, { payee: 'p-naar-buffer', imported_payee: 'Hr RA Visser' });
    expect(maakRij(bouw([t]), t).bank).toBeNull();
  });

  it('zoekt in de omschrijving en de notitie, maar niet in de complete tekst van de bank', () => {
    const pin = boeking('hoofd', '2026-09-10', -459, {
      payee: 'p-ah',
      notes: 'Albert Heijn 1079 Rotterdam NLD Kaartnr: 4556 18** **** 2703 Datum: 10-09-2026 Tijd: 09:58 Apple Pay',
      category: 'c-eten',
    });
    const eigen = boeking('hoofd', '2026-09-11', -100, {
      payee: 'p-ah',
      notes: 'voor het weekend',
      category: 'c-eten',
    });
    const index = new TransactieIndex(bouw([pin, eigen]));
    expect(index.zoek({ q: 'pinbetaling' }).aantal).toBe(1);
    expect(index.zoek({ q: 'weekend' }).aantal).toBe(1);
    // Datums en kaartnummers uit de banktekst geven geen toevalstreffers.
    expect(index.zoek({ q: '2703' }).aantal).toBe(0);
    expect(index.zoek({ q: '09-2026' }).aantal).toBe(0);
  });

  it('gebruikt de eerste regel van de notitie als er geen betaler en geen bankomschrijving is', () => {
    const t = boeking('hoofd', '2026-09-10', 250, { payee: null, imported_payee: null, notes: 'Rente\nover augustus' });
    const zonder = boeking('hoofd', '2026-09-11', 250, { payee: null, imported_payee: null });
    const b = bouw([t, zonder]);
    expect(maakRij(b, t).naam).toBe('Rente');
    expect(maakRij(b, zonder).naam).toBe('Onbekende tegenpartij');
  });

  it('noemt bij een overboeking de andere rekening, met de richting', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-10', 5_000);
    const b = bouw([uit, in_]);
    expect(maakRij(b, uit)).toMatchObject({
      naam: 'Overboeking naar Buffer',
      soort: 'intern',
      overboeking: { rekening: 'Buffer', gekoppeld: true },
    });
    expect(maakRij(b, in_)).toMatchObject({ naam: 'Overboeking van Hoofdrekening', bedrag: 5_000 });
  });

  it('meldt een overboeking waarvan de andere helft ontbreekt als niet gekoppeld', () => {
    const halve = boeking('hoofd', '2026-09-10', -5_000, { payee: 'p-naar-buffer' });
    expect(maakRij(bouw([halve]), halve).overboeking).toEqual({ rekening: 'Buffer', gekoppeld: false });
  });

  it('herkent het beginsaldo en een deel van een splitsing', () => {
    const begin = boeking('hoofd', '2026-01-01', 10_000, { starting_balance_flag: true });
    expect(maakRij(bouw([begin]), begin)).toMatchObject({ naam: 'Beginsaldo', soort: 'intern' });

    const ouder = boeking('hoofd', '2026-09-10', -6_000, { is_parent: true, payee: 'p-shop' });
    const a = boeking('hoofd', '2026-09-10', -4_000, { parent_id: ouder.id, category: 'c-eten', payee: 'p-shop' });
    const c = boeking('hoofd', '2026-09-10', -2_000, { parent_id: ouder.id, category: 'c-huur', payee: 'p-shop' });
    const b = bouw([ouder, a, c]);
    expect(maakRij(b, a).splitsing).toEqual({ totaal: -6_000, delen: 2 });
    expect(maakRij(b, c).splitsing).toEqual({ totaal: -6_000, delen: 2 });
  });

  it('geeft inkomsten en vermogensopbouw hun soort', () => {
    const loon = boeking('hoofd', '2026-09-10', 250_000, { category: 'c-salaris' });
    const sparen = boeking('hoofd', '2026-09-11', -20_000, { category: 'c-sparen' });
    const b = bouw([loon, sparen]);
    expect(maakRij(b, loon).soort).toBe('in');
    expect(maakRij(b, sparen).soort).toBe('intern');
  });
});

describe('zoeken en filteren', () => {
  const tx = [
    boeking('hoofd', '2026-01-01', 100_000, { starting_balance_flag: true }),
    boeking('hoofd', '2026-09-01', -110_000, { category: 'c-huur', payee: 'p-shop' }),
    boeking('hoofd', '2026-09-03', -1_250, { category: 'c-eten', payee: 'p-cafe' }),
    boeking('hoofd', '2026-09-05', -4_299, { category: 'c-eten', payee: 'p-ah', notes: 'Feestdiner' }),
    boeking('betaal', '2026-09-06', -899, { payee: 'p-bakker', imported_payee: 'BAKKERIJ NOORD' }),
    boeking('hoofd', '2026-09-24', 280_000, { category: 'c-salaris', payee: 'p-ah' }),
    boeking('kaart', '2026-09-25', -2_000, { category: 'c-eten', payee: 'p-ah' }),
    boeking('hoofd', '2026-10-05', -1_000, { category: 'c-eten', payee: 'p-ah' }), // toekomst
    boeking('paypal', '2026-09-07', -777, { payee: 'p-shop' }),
  ];
  const snapshot = {
    accounts: [...basis.accounts, rekening('paypal', 'PayPal', { offbudget: true })],
  };
  const boek = bouw(tx, snapshot);
  const index = new TransactieIndex(boek);

  it('toont de nieuwste eerst en laat de toekomst en verborgen rekeningen buiten de lijst', () => {
    const r = index.zoek({});
    const datums = r.rijen.map((x) => x.datum);
    expect([...datums].sort().reverse()).toEqual(datums);
    expect(r.rijen.some((x) => x.rekeningId === 'paypal')).toBe(false);
    expect(r.rijen.some((x) => x.datum > VANDAAG)).toBe(false);
    expect(r.toekomstig).toBe(1);
  });

  it('laat het beginsaldo alleen zien bij de rekening zelf', () => {
    expect(index.zoek({}).rijen.some((x) => x.naam === 'Beginsaldo')).toBe(false);
    expect(index.zoek({ rekening: 'hoofd' }).rijen.some((x) => x.naam === 'Beginsaldo')).toBe(true);
  });

  it('filtert op rekening, categorie en de groep van de categorie', () => {
    expect(ids(index.zoek({ rekening: ['betaal', 'kaart'] })).length).toBe(2);
    expect(index.zoek({ categorie: 'c-eten' }).aantal).toBe(3);
    expect(index.zoek({ categorie: ['c-eten', 'c-huur'] }).aantal).toBe(4);
    expect(index.zoek({ groep: 'vast' }).aantal).toBe(4);
  });

  it('vindt met "geen" de transacties zonder categorie', () => {
    const r = index.zoek({ categorie: 'geen' });
    expect(r.rijen.map((x) => x.rekeningId)).toEqual(['betaal']);
  });

  it('filtert op soort', () => {
    expect(index.zoek({ soort: 'in' }).aantal).toBe(1);
    expect(index.zoek({ soort: ['in', 'geen'] }).aantal).toBe(2);
    expect(index.zoek({ soort: 'intern' }).aantal).toBe(0);
  });

  it('filtert op periode, begin en einde inbegrepen', () => {
    const r = index.zoek({ van: '2026-09-03', tot: '2026-09-05' });
    expect(r.rijen.map((x) => x.datum)).toEqual(['2026-09-05', '2026-09-03']);
  });

  it('filtert op bedrag zonder teken', () => {
    expect(index.zoek({ min: 100_000 }).aantal).toBe(2);
    expect(index.zoek({ max: 1_250, min: 1_250 }).rijen[0]?.bedrag).toBe(-1_250);
  });

  it('zoekt in naam, bankomschrijving, notitie, categorie en rekening, zonder hoofdletters of accenten', () => {
    expect(index.zoek({ q: 'cafe' }).aantal).toBe(1);
    expect(index.zoek({ q: 'CAFÉ zuid' }).aantal).toBe(1);
    expect(index.zoek({ q: 'bakkerij' }).aantal).toBe(1);
    expect(index.zoek({ q: 'feestdiner' }).aantal).toBe(1);
    expect(index.zoek({ q: 'boodschappen' }).aantal).toBe(3);
    expect(index.zoek({ q: 'creditcard' }).aantal).toBe(1);
  });

  it('vindt een bedrag op de cent, met komma of punt', () => {
    expect(index.zoek({ q: '12,50' }).rijen.map((x) => x.bedrag)).toEqual([-1_250]);
    expect(index.zoek({ q: '42.99' }).rijen.map((x) => x.bedrag)).toEqual([-4_299]);
    expect(index.zoek({ q: '2800' }).rijen.map((x) => x.bedrag)).toEqual([280_000]);
  });

  it('combineert meerdere zoekwoorden met EN, en filters met de tekst', () => {
    expect(index.zoek({ q: 'albert feestdiner' }).aantal).toBe(1);
    expect(index.zoek({ q: 'albert', soort: 'in' }).aantal).toBe(1);
    expect(index.zoek({ q: 'niets van dit alles' }).aantal).toBe(0);
  });

  it('telt inkomsten en uitgaven binnen het filter, zonder overboekingen', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-20', 30_000);
    const met = new TransactieIndex(bouw([...tx, uit, in_], snapshot));
    const r = met.zoek({});
    expect(r.in).toBe(280_000);
    expect(r.uit).toBe(110_000 + 1_250 + 4_299 + 2_000);
    // De bakker heeft nog geen categorie: dat telt op het Dashboard nog niet mee en staat apart.
    expect(r.geen).toBe(-899);
    expect(r.aantal).toBe(tx.length - 3 + 2);
  });

  it('verrekent een teruggave op een uitgavencategorie met de uitgaven, zoals het Dashboard', () => {
    const met = new TransactieIndex(
      bouw([
        boeking('hoofd', '2026-09-03', -5_000, { category: 'c-eten' }),
        boeking('hoofd', '2026-09-04', 1_500, { category: 'c-eten' }),
      ]),
    );
    const r = met.zoek({});
    expect(r.uit).toBe(3_500);
    expect(r.in).toBe(0);
  });

  it('meldt de som van het filter, niet van de pagina', () => {
    const r = index.zoek({ categorie: 'c-eten', limit: 1 });
    expect(r.rijen).toHaveLength(1);
    expect(r.aantal).toBe(3);
    expect(r.uit).toBe(1_250 + 4_299 + 2_000);
  });

  it('vindt één transactie op id', () => {
    const t = tx[2];
    expect(index.rij(t?.id ?? '')?.bedrag).toBe(-1_250);
    expect(index.rij('bestaat-niet')).toBeUndefined();
  });
});

describe('bladeren', () => {
  const tx = Array.from({ length: 25 }, (_, i) =>
    boeking('hoofd', `2026-09-${String((i % 10) + 1).padStart(2, '0')}`, -(100 + i), {
      category: 'c-eten',
      sort_order: i,
    }),
  );
  const boek = bouw(tx);
  const index = new TransactieIndex(boek);

  it('geeft pagina’s zonder gaten of dubbelen, met de cursor van de laatste rij', () => {
    const alles = index.zoek({ limit: 200 });
    const gezien: string[] = [];
    let cursor: string | undefined;
    let pagina = 0;
    do {
      const r = index.zoek({ limit: 10, ...(cursor ? { cursor } : {}) });
      gezien.push(...r.rijen.map((x) => x.id));
      cursor = r.volgende ?? undefined;
      pagina++;
    } while (cursor && pagina < 10);
    expect(pagina).toBe(3);
    expect(gezien).toEqual(alles.rijen.map((x) => x.id));
    expect(new Set(gezien).size).toBe(25);
  });

  it('geeft geen volgende pagina als alles op één pagina past', () => {
    expect(index.zoek({ limit: 25 }).volgende).toBeNull();
    expect(index.zoek({ limit: 24 }).volgende).not.toBeNull();
  });

  it('weigert een cursor die niet klopt', () => {
    expect(() => index.zoek({ cursor: 'onzin' })).toThrow(OngeldigeCursor);
    expect(() => index.zoek({ cursor: Buffer.from('[1,2]').toString('base64url') })).toThrow(OngeldigeCursor);
  });

  it('blijft kloppen als er tussen twee pagina’s een nieuwe transactie bij komt', () => {
    const eerste = index.zoek({ limit: 10 });
    const nieuw = new TransactieIndex(
      bouw([...tx, boeking('hoofd', '2026-09-30', -1, { category: 'c-eten', sort_order: 99 })]),
    );
    const tweede = nieuw.zoek({ limit: 10, ...(eerste.volgende ? { cursor: eerste.volgende } : {}) });
    // De nieuwste is boven aan gekomen en verschuift de pagina's niet: de tweede pagina sluit aan op de eerste.
    expect(tweede.rijen[0]?.id).toBe(index.zoek({ limit: 11 }).rijen[10]?.id);
  });

  it('pagineert altijd tot precies alle rijen, in dezelfde volgorde', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            dag: fc.integer({ min: 1, max: 28 }),
            bedrag: fc.integer({ min: 1, max: 99_999 }),
            volgorde: fc.integer({ min: 0, max: 5 }),
          }),
          { minLength: 0, maxLength: 60 },
        ),
        fc.integer({ min: 1, max: 17 }),
        (rijen, limit) => {
          const b = bouw(
            rijen.map((r) =>
              boeking('hoofd', `2026-09-${String(r.dag).padStart(2, '0')}`, -r.bedrag, {
                category: 'c-eten',
                sort_order: r.volgorde,
              }),
            ),
          );
          const idx = new TransactieIndex(b);
          const alles = idx.zoek({ limit: 200 }).rijen.map((x) => x.id);
          const gezien: string[] = [];
          let cursor: string | undefined;
          for (let n = 0; n < 100; n++) {
            const r = idx.zoek({ limit, ...(cursor ? { cursor } : {}) });
            gezien.push(...r.rijen.map((x) => x.id));
            if (!r.volgende) break;
            cursor = r.volgende;
          }
          expect(gezien).toEqual(alles);
        },
      ),
    );
  });
});

describe('hulpfuncties', () => {
  it('haalt accenten en hoofdletters weg', () => {
    expect(normaliseer('Café ÉÈ Zoë')).toBe('cafe ee zoe');
  });

  it('leest een bedrag uit tekst, en herkent tekst die er geen is', () => {
    expect(bedragUitTekst('12')).toBe(1_200);
    expect(bedragUitTekst('12,5')).toBe(1_250);
    expect(bedragUitTekst('12,05')).toBe(1_205);
    expect(bedragUitTekst('-3.50')).toBe(350);
    expect(bedragUitTekst('12,555')).toBeNull();
    expect(bedragUitTekst('abc')).toBeNull();
    expect(bedragUitTekst('1e5')).toBeNull();
  });

  it('bewaart per boek één index', () => {
    const b = bouw([]);
    expect(indexVan(b)).toBe(indexVan(b));
    expect(indexVan(bouw([]))).not.toBe(indexVan(b));
  });
});
