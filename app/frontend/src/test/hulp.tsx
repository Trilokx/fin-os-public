/** Bouwstenen voor tests van de frontend. */
import {
  type Dashboard,
  DashboardSchema,
  type Kasstroom,
  KasstroomSchema,
  type Opties,
  OptiesSchema,
  type RekeningDetail,
  RekeningDetailSchema,
  type Rekeningen,
  RekeningenSchema,
  type Transactie,
  type TransactieLijst,
  TransactieLijstSchema,
  TransactieSchema,
} from '@finos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { maakRouter } from '../router';

/** Een geldige transactie: een boodschap bij de Albert Heijn, ingedeeld; `extra` past velden aan. */
export function maakTransactie(extra: Partial<Transactie> = {}): Transactie {
  return TransactieSchema.parse({
    id: 'tx-1',
    datum: '2026-09-29',
    rekeningId: 'rek-hoofd',
    rekening: 'Hoofdrekening',
    bedrag: -4_299,
    naam: 'Albert Heijn',
    bank: 'ALBERT HEIJN 1234 AMSTERDAM NLD',
    omschrijving: null,
    banktekst: null,
    notitie: null,
    categorieId: 'c-eten',
    categorie: 'Boodschappen',
    groep: 'Boodschappen en eten',
    soort: 'uit',
    overboeking: null,
    splitsing: null,
    indeelbaar: true,
    eenmalig: false,
    sleutel: 'ALBERT HEIJN',
    herkomst: null,
    nietMeetellen: false,
    logo: null,
    ...extra,
  });
}

/** Een geldige lijst; zonder `rijen` een paar transacties over twee dagen. */
export function maakLijst(rijen?: Transactie[], extra: Partial<TransactieLijst> = {}): TransactieLijst {
  const lijst = rijen ?? [
    maakTransactie({ id: 'tx-1', datum: '2026-09-30', naam: 'Albert Heijn', bedrag: -4_299 }),
    maakTransactie({
      id: 'tx-2',
      datum: '2026-09-30',
      naam: 'Werkgever BV',
      bedrag: 280_000,
      soort: 'in',
      categorieId: 'c-salaris',
      categorie: 'Salaris',
      groep: 'Inkomen',
      bank: null,
    }),
    maakTransactie({
      id: 'tx-3',
      datum: '2026-09-29',
      naam: 'Overboeking naar Buffer',
      bedrag: -30_000,
      soort: 'intern',
      categorieId: null,
      categorie: null,
      groep: null,
      bank: null,
      overboeking: { rekening: 'Buffer', gekoppeld: true },
      indeelbaar: false,
      sleutel: null,
    }),
  ];
  return TransactieLijstSchema.parse({
    rijen: lijst,
    aantal: lijst.length,
    in: lijst.filter((t) => t.soort === 'in').reduce((som, t) => som + t.bedrag, 0),
    uit: lijst.filter((t) => t.soort === 'uit').reduce((som, t) => som - t.bedrag, 0),
    geen: lijst.filter((t) => t.soort === 'geen').reduce((som, t) => som + t.bedrag, 0),
    volgende: null,
    toekomstig: 0,
    ...extra,
  });
}

/** Opties met een handvol rekeningen en categorieen. */
export function maakOpties(wijzig: (o: Opties) => void = () => {}): Opties {
  const opties: Opties = {
    vandaag: '2026-09-30',
    rekeningen: [
      { id: 'rek-hoofd', naam: 'Hoofdrekening', groep: 'betalen', gesloten: false, buitenBudget: false },
      { id: 'rek-buffer', naam: 'Buffer', groep: 'sparen', gesloten: false, buitenBudget: false },
      { id: 'rek-kaart', naam: 'Creditcard', groep: 'schulden', gesloten: false, buitenBudget: false },
    ],
    categorieen: [
      {
        id: 'c-salaris',
        naam: 'Salaris',
        groepId: 'g-inkomen',
        groep: 'Inkomen',
        inkomen: true,
        verborgen: false,
        telt: 'in',
      },
      { id: 'c-huur', naam: 'Huur', groepId: 'g-wonen', groep: 'Wonen', inkomen: false, verborgen: false, telt: 'uit' },
      {
        id: 'c-eten',
        naam: 'Boodschappen',
        groepId: 'g-eten',
        groep: 'Boodschappen en eten',
        inkomen: false,
        verborgen: false,
        telt: 'uit',
      },
      {
        id: 'c-oud',
        naam: 'Oude categorie',
        groepId: 'g-eten',
        groep: 'Boodschappen en eten',
        inkomen: false,
        verborgen: true,
        telt: 'uit',
      },
    ],
  };
  wijzig(opties);
  return OptiesSchema.parse(opties);
}

/** Kasstroom over drie maanden: juli en augustus volledig, september lopend, met één transactie zonder categorie. */
export function maakKasstroom(wijzig: (k: Kasstroom) => void = () => {}): Kasstroom {
  const periode = (sleutel: string, in_: number, uit: number, extra = {}) => ({
    sleutel,
    van: `${sleutel}-01`,
    tot: `${sleutel}-${sleutel.endsWith('09') ? '30' : '31'}`,
    in: in_,
    uit,
    over: in_ - uit,
    spaarquote: Math.round(((in_ - uit) * 1000) / in_) / 10,
    lopend: false,
    volledig: true,
    ...extra,
  });
  const k: Kasstroom = {
    per: 'maand',
    vandaag: '2026-09-30',
    eersteMaand: '2026-07',
    van: '2026-07',
    tot: '2026-09',
    perioden: [
      periode('2026-07', 280_000, 190_000, { volledig: false }),
      periode('2026-08', 280_000, 210_000),
      periode('2026-09', 280_000, 150_000, { lopend: true, volledig: false }),
    ],
    totaal: { in: 840_000, uit: 550_000, over: 290_000, spaarquote: 34.5 },
    gemiddeld: { perioden: 1, in: 280_000, uit: 210_000, over: 70_000, eenmalig: 0 },
    uitgaven: [
      {
        groep: 'Vaste lasten',
        bedrag: 400_000,
        categorieen: [{ id: 'c-huur', naam: 'Huur', bedrag: 400_000 }],
      },
      {
        groep: 'Dagelijks',
        bedrag: 150_000,
        categorieen: [{ id: 'c-boodschappen', naam: 'Boodschappen', bedrag: 150_000 }],
      },
    ],
    inkomsten: [
      { groep: 'Inkomen', bedrag: 840_000, categorieen: [{ id: 'c-salaris', naam: 'Salaris', bedrag: 840_000 }] },
    ],
    zonderCategorie: { aantal: 1, bedrag: -2_500 },
    winkels: [
      { naam: 'Woonstichting', bedrag: 400_000, aantal: 3 },
      { naam: 'Albert Heijn', bedrag: 120_000, aantal: 24 },
    ],
    sankey: {
      knopen: [
        { id: 'totaal', naam: 'Inkomen', soort: 'totaal' },
        { id: 'in:c-salaris', naam: 'Salaris', soort: 'in' },
        { id: 'uit:Vaste lasten', naam: 'Vaste lasten', soort: 'uit' },
        { id: 'uit:Dagelijks', naam: 'Dagelijks', soort: 'uit' },
        { id: 'over', naam: 'Over', soort: 'over' },
      ],
      stromen: [
        { van: 'in:c-salaris', naar: 'totaal', bedrag: 840_000 },
        { van: 'totaal', naar: 'uit:Vaste lasten', bedrag: 400_000 },
        { van: 'totaal', naar: 'uit:Dagelijks', bedrag: 150_000 },
        { van: 'totaal', naar: 'over', bedrag: 290_000 },
      ],
    },
  };
  wijzig(k);
  return KasstroomSchema.parse(k);
}

/** Rekeningen: een gekoppelde die klopt, een spaarpot, en pensioen en een schuld buiten budget. */
export function maakRekeningen(wijzig: (r: Rekeningen) => void = () => {}): Rekeningen {
  const lijn = Array.from({ length: 30 }, (_, i) => 100_000 + i * 500);
  const punten = Array.from({ length: 40 }, (_, i) => ({
    d: new Date(Date.UTC(2026, 7, 22 + i)).toISOString().slice(0, 10),
    v: 500_000 + i * 2_000,
  }));
  const eind = punten.at(-1)?.v ?? 0;
  const verloop = {
    nu: eind,
    punten,
    perioden: [
      { sleutel: '1M' as const, vanaf: '2026-08-30', begin: eind - 60_000, eind, verschil: 60_000 },
      { sleutel: '3M' as const, vanaf: '2026-08-22', begin: 500_000, eind, verschil: eind - 500_000 },
      { sleutel: '6M' as const, vanaf: '2026-08-22', begin: 500_000, eind, verschil: eind - 500_000 },
      { sleutel: '1J' as const, vanaf: '2026-08-22', begin: 500_000, eind, verschil: eind - 500_000 },
    ],
  };
  const rekeningen: Rekeningen = {
    meta: { vandaag: '2026-09-30', geladen: '2026-09-30T07:00:00.000Z', sync: '2026-09-30T05:30:00.000Z' },
    netto: 700_000,
    bezit: 1_100_000,
    schuld: 400_000,
    groepen: [
      {
        sleutel: 'betalen',
        naam: 'Betalen',
        totaal: 120_000,
        rekeningen: [
          {
            beheer: { naam: false, stand: false, sluiten: false },
            id: 'rek-hoofd',
            naam: 'Hoofdrekening',
            groep: 'betalen',
            saldo: 120_000,
            buitenBudget: false,
            laatsteBoeking: '2026-09-29',
            aantalBoekingen: 300,
            afgeleid: null,
            bank: { status: 'klopt', bank: 120_000, verschil: 0 },
            lijn,
          },
        ],
      },
      {
        sleutel: 'sparen',
        naam: 'Sparen',
        totaal: 380_000,
        rekeningen: [
          {
            beheer: { naam: false, stand: false, sluiten: false },
            id: 'rek-buffer',
            naam: 'Buffer',
            groep: 'sparen',
            saldo: 380_000,
            buitenBudget: false,
            laatsteBoeking: '2026-09-25',
            aantalBoekingen: 40,
            afgeleid: null,
            bank: null,
            lijn,
          },
        ],
      },
      {
        sleutel: 'beleggen',
        naam: 'Beleggen',
        totaal: 600_000,
        rekeningen: [
          {
            beheer: { naam: false, stand: true, sluiten: false },
            id: 'rek-pensioen',
            naam: 'Pensioen',
            groep: 'beleggen',
            saldo: 600_000,
            buitenBudget: true,
            laatsteBoeking: null,
            aantalBoekingen: 0,
            afgeleid: null,
            bank: null,
            lijn: null,
          },
        ],
      },
      {
        sleutel: 'schulden',
        naam: 'Leningen & kaarten',
        totaal: -400_000,
        rekeningen: [
          {
            beheer: { naam: false, stand: true, sluiten: false },
            id: 'rek-duo',
            naam: 'DUO',
            groep: 'schulden',
            saldo: -400_000,
            buitenBudget: true,
            laatsteBoeking: null,
            aantalBoekingen: 0,
            afgeleid: null,
            bank: null,
            lijn: null,
          },
        ],
      },
    ],
    verloop: { netto: verloop, nettoVanaf: '2026-08-22', geld: verloop },
    bankControle: { gecontroleerd: 1, klopt: 1, wijktAf: 0 },
    nietMee: [],
  };
  wijzig(rekeningen);
  return RekeningenSchema.parse(rekeningen);
}

export function maakRekeningDetail(wijzig: (d: RekeningDetail) => void = () => {}): RekeningDetail {
  const r = maakRekeningen();
  const rekening = r.groepen[0]?.rekeningen[0];
  if (!rekening) throw new Error('testgegevens kloppen niet');
  const detail: RekeningDetail = { meta: r.meta, rekening, verloop: r.verloop.geld };
  wijzig(detail);
  return RekeningDetailSchema.parse(detail);
}

/** Een geldig Dashboard met vaste, overzichtelijke getallen; `wijzig` past delen aan. */
export function maakDashboard(wijzig: (d: Dashboard) => void = () => {}): Dashboard {
  const punten = Array.from({ length: 100 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 5, 23 + i));
    return { d: d.toISOString().slice(0, 10), v: 300_000 + i * 1_000 };
  });
  const eind = punten.at(-1)?.v ?? 0;
  const dashboard: Dashboard = {
    meta: {
      vandaag: '2026-09-30',
      maand: '2026-09',
      naam: 'Demo',
      geladen: '2026-09-30T07:00:00.000Z',
      versie: 'abc',
      sync: '2026-09-29T14:53:58.000Z',
    },
    geldOpRekeningen: {
      nu: eind,
      punten,
      perioden: [
        { sleutel: '1M', vanaf: '2026-08-30', begin: eind - 31_000, eind, verschil: 31_000 },
        { sleutel: '3M', vanaf: '2026-06-30', begin: eind - 92_000, eind, verschil: 92_000 },
        { sleutel: '6M', vanaf: '2026-06-23', begin: 300_000, eind, verschil: eind - 300_000 },
        { sleutel: '1J', vanaf: '2026-06-23', begin: 300_000, eind, verschil: eind - 300_000 },
      ],
    },
    vermogen: {
      bezit: 1_000_000,
      schuld: 12_000_000,
      netto: -11_000_000,
      bezitDelen: [
        { sleutel: 'beleggen', naam: 'Beleggen', waarde: 600_000 },
        { sleutel: 'sparen', naam: 'Sparen', waarde: 400_000 },
      ],
      schuldDelen: [{ sleutel: 'duo', naam: 'DUO', waarde: 12_000_000 }],
      buiten: [
        {
          naam: 'Vastgoed',
          waarde: 15_000_000,
          notitie: 'Nog niet opgeleverd. Telt nog niet mee in je nettovermogen.',
        },
      ],
    },
    dezeMaand: {
      maand: '2026-09',
      inkomen: 281_400,
      uitgaven: 256_900,
      over: 24_500,
      tempo: {
        dagenInMaand: 30,
        dagNu: 30,
        dezeMaand: Array.from({ length: 30 }, (_, i) => Math.round((256_900 / 30) * (i + 1))),
        gemiddelde: Array.from({ length: 30 }, (_, i) => Math.round((300_000 / 30) * (i + 1))),
        gemiddeldeMaanden: 3,
        eenmalig: 0,
      },
    },
    kasstroom: {
      maanden: [
        { m: '2026-07', in: 280_000, uit: 300_000, over: -20_000, lopend: false },
        { m: '2026-08', in: 280_000, uit: 260_000, over: 20_000, lopend: false },
        { m: '2026-09', in: 281_400, uit: 256_900, over: 24_500, lopend: true },
      ],
      samenvatting: { volleMaanden: 2, gemiddeldOver: 0, eenmalig: 0, maandenTekort: 1 },
    },
    categorieen: {
      maand: '2026-09',
      gemiddeldeMaanden: 3,
      rijen: [
        { id: 'c-huur', naam: 'Huur', groep: 'Wonen', dezeMaand: 110_000, gemiddeld: 110_000 },
        { id: 'c-eten', naam: 'Boodschappen', groep: 'Boodschappen en eten', dezeMaand: 42_000, gemiddeld: 36_000 },
        { id: 'c-ov', naam: 'OV', groep: 'Vervoer', dezeMaand: 8_000, gemiddeld: 12_500 },
      ],
      overig: 96_900,
    },
    teBeoordelen: {
      aantal: 3,
      recent: [
        maakTransactie({
          id: 't1',
          naam: 'Bol',
          datum: '2026-09-28',
          bedrag: -2_350,
          categorieId: null,
          categorie: null,
          groep: null,
          soort: 'geen',
        }),
        maakTransactie({
          id: 't2',
          naam: 'Bakkerij De Graaf',
          datum: '2026-09-27',
          bedrag: -1_875,
          bank: 'BAKKERIJ DE GRAAF 5521 UTRECHT NLD',
          categorieId: null,
          categorie: null,
          groep: null,
          soort: 'geen',
        }),
      ],
    },
    aandacht: [
      {
        sleutel: 'zonder-categorie',
        niveau: 'let-op',
        titel: '3 transacties zonder categorie',
        tekst: 'Van de laatste drie maanden.',
        actie: 'transacties',
      },
      { sleutel: 'controle', niveau: 'goed', titel: 'Cijfers gecontroleerd', tekst: 'Alles sluit aan.', actie: null },
    ],
  };
  wijzig(dashboard);
  return DashboardSchema.parse(dashboard);
}

type Antwoord = { status?: number; json: unknown } | 'netwerkfout';

/** Vervangt `fetch` door antwoorden per pad; onbekende paden geven een 404. */
export function mockFetch(routes: Record<string, Antwoord | ((init?: RequestInit) => Antwoord | Promise<Antwoord>)>) {
  const aanroepen: Array<{ pad: string; init?: RequestInit }> = [];
  const mock = vi.fn(async (invoer: RequestInfo | URL, init?: RequestInit) => {
    const pad = String(invoer).replace(/^https?:\/\/[^/]+/, '');
    aanroepen.push({ pad, ...(init ? { init } : {}) });
    // Een route zonder query geldt ook voor dat pad mét query (bijvoorbeeld een filter of een pagina).
    const gekozen = routes[pad] ?? routes[pad.split('?')[0] ?? pad];
    // Een antwoord mag een belofte zijn: zo kan een test de server even laten wachten.
    const antwoord = await (typeof gekozen === 'function' ? gekozen(init) : gekozen);
    if (antwoord === 'netwerkfout') throw new TypeError('Failed to fetch');
    if (!antwoord) return new Response(JSON.stringify({ fout: 'Onbekend adres' }), { status: 404 });
    return new Response(JSON.stringify(antwoord.json), {
      status: antwoord.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', mock);
  return { mock, aanroepen };
}

/** Rendert de hele app (shell en pagina's) op een pad, met een verse cache. */
export async function renderApp(pad = '/') {
  const router = maakRouter(createMemoryHistory({ initialEntries: [pad] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchInterval: false } } });
  await router.load();
  const resultaat = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, client, ...resultaat };
}
