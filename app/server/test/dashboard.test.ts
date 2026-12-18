import { DashboardSchema } from '@finos/shared';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FixtureBron, fixtureOmgeving, maakFixture } from '../src/bron/fixture';
import { Boek } from '../src/domein/boek';
import { bouwDashboard } from '../src/domein/dashboard';
import { maandVan, plusDagen, plusMaanden } from '../src/domein/datum';
import { bepaalVermogen } from '../src/domein/rekeningen';
import { indexVan } from '../src/domein/transacties';
import type { Snapshot } from '../src/domein/types';
import { boeking, overboeking, VANDAAG, wereld } from './hulp';

const NU = new Date('2026-09-30T10:00:00Z');
const omgeving = fixtureOmgeving(NU);
const opties = { versie: 'test', geladen: NU, ladenFout: null };
const dashboard = (snapshot: Snapshot) => bouwDashboard(new Boek(snapshot, VANDAAG), omgeving, opties);
const som = (getallen: number[]) => getallen.reduce((s, g) => s + g, 0);

/**
 * Een onafhankelijke, bewust simpele herberekening van inkomen en uitgaven per
 * maand, rechtstreeks uit de ruwe gegevens. Als de server hiervan afwijkt is
 * een van beide fout.
 */
function orakel(snapshot: Snapshot, vandaag: string) {
  const rekeningen = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const categorieen = new Map(snapshot.categories.map((c) => [c.id, c]));
  const groepen = new Map(snapshot.groups.map((g) => [g.id, g.name]));
  const naarEigen = new Set(snapshot.payees.filter((p) => p.transfer_acct).map((p) => p.id));
  const totalen = new Map<string, { in: number; uit: number }>();
  const perCategorie = new Map<string, Map<string, number>>();
  const sinds = `${plusMaanden(maandVan(vandaag), -2)}-01`;
  let zonderCategorie = 0;
  for (const t of snapshot.tx) {
    if (t.is_parent || t.date > vandaag || t.starting_balance_flag || t.transfer_id) continue;
    if (t.payee && naarEigen.has(t.payee)) continue;
    if (rekeningen.get(t.account)?.offbudget !== false) continue;
    const c = t.category ? categorieen.get(t.category) : undefined;
    if (!c) {
      if (t.date >= sinds) zonderCategorie++;
      continue;
    }
    const m = t.date.slice(0, 7);
    const r = totalen.get(m) ?? { in: 0, uit: 0 };
    if (c.is_income) r.in += t.amount;
    else if (groepen.get(c.group_id) !== 'Vermogensopbouw') {
      r.uit -= t.amount;
      const perMaand = perCategorie.get(m) ?? new Map<string, number>();
      perMaand.set(c.id, (perMaand.get(c.id) ?? 0) - t.amount);
      perCategorie.set(m, perMaand);
    }
    totalen.set(m, r);
  }
  return { totalen, perCategorie, zonderCategorie };
}

function controleer(snapshot: Snapshot) {
  const boek = new Boek(snapshot, VANDAAG);
  const d = bouwDashboard(boek, omgeving, opties);

  // Het antwoord haalt het contract.
  expect(DashboardSchema.safeParse(d).success).toBe(true);

  // Vermogen: netto = bezit - schuld = som van alle getoonde saldi; de delen tellen op tot het totaal.
  const rekeningen = bepaalVermogen(boek).rekeningen;
  expect(d.vermogen.netto).toBe(d.vermogen.bezit - d.vermogen.schuld);
  expect(d.vermogen.netto).toBe(som(rekeningen.map((r) => r.saldo)));
  expect(som(d.vermogen.bezitDelen.map((x) => x.waarde))).toBe(d.vermogen.bezit);
  expect(som(d.vermogen.schuldDelen.map((x) => x.waarde))).toBe(d.vermogen.schuld);

  // Geld op rekeningen: sluit aan op de saldi van betaalrekeningen, potten en creditcard.
  if (d.geldOpRekeningen) {
    const { nu, punten } = d.geldOpRekeningen;
    const liquide = rekeningen.filter((r) => ['betalen', 'sparen'].includes(r.groep) || r.naam === 'Creditcard');
    expect(nu).toBe(som(liquide.map((r) => r.saldo)));
    expect(punten.at(-1)).toEqual({ d: VANDAAG, v: nu });
    for (let i = 1; i < punten.length; i++) {
      expect(punten[i]?.d).toBe(plusDagen(punten[i - 1]?.d ?? '', 1));
    }
  }

  // Maandcijfers kloppen met de onafhankelijke herberekening.
  const verwacht = orakel(snapshot, VANDAAG);
  for (const m of d.kasstroom.maanden) {
    const v = verwacht.totalen.get(m.m) ?? { in: 0, uit: 0 };
    expect(m.in).toBe(v.in);
    expect(m.uit).toBe(v.uit);
    expect(m.over).toBe(m.in - m.uit);
  }
  const huidig = verwacht.totalen.get(maandVan(VANDAAG)) ?? { in: 0, uit: 0 };
  expect(d.dezeMaand).toMatchObject({ inkomen: huidig.in, uitgaven: huidig.uit, over: huidig.in - huidig.uit });
  expect(d.dezeMaand.tempo.dezeMaand).toHaveLength(d.dezeMaand.tempo.dagNu);
  expect(d.dezeMaand.tempo.dezeMaand.at(-1)).toBe(huidig.uit);

  // Categorieën: de getoonde rijen plus "overig" zijn precies de uitgaven van deze maand, elke rij klopt met de herberekening.
  const dezeCategorieen = verwacht.perCategorie.get(maandVan(VANDAAG)) ?? new Map<string, number>();
  expect(som(d.categorieen.rijen.map((r) => r.dezeMaand)) + d.categorieen.overig).toBe(huidig.uit);
  for (const r of d.categorieen.rijen) expect(r.dezeMaand).toBe(dezeCategorieen.get(r.id) ?? 0);
  expect(d.categorieen.rijen.length).toBeLessThanOrEqual(6);

  // Te beoordelen: hetzelfde aantal als de herberekening (de demo heeft geen categorie "Te beoordelen").
  expect(d.teBeoordelen.aantal).toBe(verwacht.zonderCategorie);
  expect(d.teBeoordelen.recent).toHaveLength(Math.min(5, verwacht.zonderCategorie));
  for (const r of d.teBeoordelen.recent) expect(r.categorieId).toBeNull();

  // De lijst met transacties komt op dezelfde maandcijfers uit als het Dashboard: elk getal is herleidbaar.
  const lijst = indexVan(boek).zoek({ van: `${maandVan(VANDAAG)}-01`, tot: VANDAAG, soort: ['in', 'uit'], limit: 1 });
  expect(lijst.in).toBe(huidig.in);
  expect(lijst.uit).toBe(huidig.uit);
  return d;
}

describe('dashboard op de demo-administratie', () => {
  const snapshot = maakFixture({ vandaag: VANDAAG });

  it('haalt het contract en alle invarianten', () => {
    controleer(snapshot);
  });

  it('is deterministisch', () => {
    expect(dashboard(maakFixture({ vandaag: VANDAAG }))).toEqual(dashboard(snapshot));
  });

  it('bevat wat een demo moet laten zien', () => {
    const d = dashboard(snapshot);
    expect(d.geldOpRekeningen?.punten.length).toBeGreaterThan(300);
    expect(d.vermogen.schuld).toBeGreaterThan(0);
    expect(d.vermogen.bezit).toBeGreaterThan(0);
    expect(d.kasstroom.maanden).toHaveLength(12);
    expect(d.dezeMaand.tempo.gemiddelde).not.toBeNull();
    expect(d.aandacht.map((a) => a.sleutel)).toContain('zonder-categorie');
  });

  it('negeert transacties in de toekomst volledig', () => {
    const zonderToekomst: Snapshot = { ...snapshot, tx: snapshot.tx.filter((t) => t.date <= VANDAAG) };
    expect(snapshot.tx.some((t) => t.date > VANDAAG)).toBe(true);
    expect(dashboard(snapshot)).toEqual(dashboard(zonderToekomst));
  });

  it('een gekoppelde overboeking verandert geen totalen en niet het vermogen', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-15', 12_345);
    const voor = dashboard(wereld([boeking('hoofd', '2026-01-01', 100_000, { starting_balance_flag: true })]));
    const na = dashboard(wereld([boeking('hoofd', '2026-01-01', 100_000, { starting_balance_flag: true }), uit, in_]));
    // Geld verschuift tussen rekeningen (dus de samenstelling verandert), het totaal niet.
    expect(na.vermogen.netto).toBe(voor.vermogen.netto);
    expect(na.dezeMaand).toEqual(voor.dezeMaand);
    expect(na.kasstroom.samenvatting).toEqual(voor.kasstroom.samenvatting);
  });
});

describe('dashboard bij willekeurige boekingen', () => {
  const rekeningen = ['hoofd', 'betaal', 'kaart', 'buffer', 'pensioen', 'duo'] as const;
  const categorieen = [null, 'c-salaris', 'c-huur', 'c-eten', 'c-sparen'] as const;

  const zeldzaam = fc.integer({ min: 0, max: 19 }).map((n) => n === 0);
  const boekingArb = fc.record({
    account: fc.constantFrom(...rekeningen),
    dagen: fc.integer({ min: -450, max: 15 }),
    bedrag: fc.integer({ min: -400_000, max: 400_000 }),
    categorie: fc.constantFrom(...categorieen),
    beginsaldo: zeldzaam,
    ouder: zeldzaam,
  });

  it('houdt alle invarianten', () => {
    fc.assert(
      fc.property(fc.array(boekingArb, { maxLength: 60 }), (lijst) => {
        const tx = [
          // Een vast ankerpunt, zodat de eerste boeking niet schuift.
          boeking('hoofd', '2025-06-01', -100, { category: 'c-eten' }),
          ...lijst.map((b) =>
            boeking(b.account, plusDagen(VANDAAG, b.dagen), b.bedrag, {
              category: b.categorie,
              starting_balance_flag: b.beginsaldo,
              is_parent: b.ouder,
            }),
          ),
        ];
        controleer(wereld(tx));
      }),
      { numRuns: 150 },
    );
  });

  it('een gekoppelde overboeking tussen twee getoonde rekeningen verandert nooit iets', () => {
    fc.assert(
      fc.property(
        fc.array(boekingArb, { maxLength: 30 }),
        fc.constantFrom(...rekeningen.slice(0, 4)),
        fc.constantFrom(...rekeningen.slice(0, 4)),
        fc.integer({ min: -300, max: 0 }),
        fc.integer({ min: 1, max: 900_000 }),
        (lijst, van, naar, dagen, bedrag) => {
          fc.pre(van !== naar);
          // Een aflossing van de creditcard zonder ingelezen kaartregels telt bewust als uitgave (kaartafschrift).
          fc.pre(naar !== 'kaart');
          const basis = [
            boeking('hoofd', '2025-06-01', -100, { category: 'c-eten' }),
            ...lijst.map((b) => boeking(b.account, plusDagen(VANDAAG, b.dagen), b.bedrag, { category: b.categorie })),
          ];
          const [uit, in_] = overboeking(van, naar, plusDagen(VANDAAG, dagen), bedrag);
          const voor = dashboard(wereld(basis));
          const na = dashboard(wereld([...basis, uit, in_]));
          // Bezit en schuld apart kunnen verschuiven (een rekening kan door nul gaan); het netto niet.
          expect(na.vermogen.netto).toBe(voor.vermogen.netto);
          expect(na.dezeMaand).toEqual(voor.dezeMaand);
          expect(na.kasstroom).toEqual(voor.kasstroom);
          expect(na.geldOpRekeningen).toEqual(voor.geldOpRekeningen);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('FixtureBron', () => {
  it('geeft bij elke keer laden een eigen kopie', async () => {
    const bron = new FixtureBron({ vandaag: VANDAAG });
    const eerste = await bron.laad();
    eerste.tx.length = 0;
    expect((await bron.laad()).tx.length).toBeGreaterThan(100);
  });
});
