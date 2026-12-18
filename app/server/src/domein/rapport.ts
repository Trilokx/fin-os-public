/**
 * Rapporten: uitgaven, inkomsten, kasstroom en vermogen over een periode,
 * per dag, week, maand, kwartaal of jaar, met filters op rekening, categorie
 * en tegenpartij.
 *
 * Zelfde regels als overal: uitgaven en inkomsten zijn transacties van soort
 * `uit` en `in` (teruggaven verrekend), overboekingen en vermogensopbouw
 * tellen niet mee, en wat nog geen categorie heeft wordt apart genoemd.
 * Vermogen volgt de rekeningen en de "niet eerder dan bekend"-regel van de
 * pagina Rekeningen.
 */
import type {
  IsoDatum,
  Rapport,
  RapportGroepeer,
  RapportPer,
  RapportPeriode,
  RapportReeks,
  RapportSoort,
  RapportVraag,
} from '@finos/shared';
import { HttpFout } from '../fout';
import type { Boek } from './boek';
import { dagenVerschil, eindeMaand, langeDatum, maandVan, plusDagen, plusMaanden } from './datum';
import { maakSankey, periodeSleutel, periodeStart, verdeling } from './kasstroom';
import { bepaalVermogen } from './rekeningen';
import { maakRij } from './transacties';
import type { Transaction } from './types';

/** Zoveel delen krijgen een eigen reeks; de rest wordt samen "Overige". */
const MAX_REEKSEN = 7;
/** Zoveel vakken passen op een tijdas; daarboven een grotere indeling kiezen. */
const MAX_VAKKEN = 400;
/** Een eigen periode van hooguit twintig jaar. */
const MAX_DAGEN = 20 * 366;

export interface Vak {
  sleutel: string;
  van: IsoDatum;
  tot: IsoDatum;
  lopend: boolean;
}

/** Van en tot van een periode, ten opzichte van vandaag; nooit na vandaag. */
export function periodeBereik(
  periode: RapportPeriode,
  vandaag: IsoDatum,
  eigen: { van?: IsoDatum | undefined; tot?: IsoDatum | undefined },
): { van: IsoDatum; tot: IsoDatum } {
  const maand = maandVan(vandaag);
  switch (periode) {
    case 'deze-maand':
      return { van: `${maand}-01`, tot: vandaag };
    case 'vorige-maand': {
      const vorige = plusMaanden(maand, -1);
      return { van: `${vorige}-01`, tot: eindeMaand(vorige) };
    }
    case '3m':
    case '6m':
    case '12m':
      return { van: `${plusMaanden(maand, -(Number.parseInt(periode, 10) - 1))}-01`, tot: vandaag };
    case 'dit-jaar':
      return { van: `${vandaag.slice(0, 4)}-01-01`, tot: vandaag };
    case 'eigen': {
      if (!eigen.van || !eigen.tot) throw new HttpFout(400, 'Kies bij een eigen periode een begin- en einddatum.');
      if (eigen.van > eigen.tot) throw new HttpFout(400, 'De periode begint na het einde.');
      if (eigen.van > vandaag) throw new HttpFout(400, 'De periode begint na vandaag.');
      if (dagenVerschil(eigen.van, eigen.tot) > MAX_DAGEN)
        throw new HttpFout(400, 'Kies een periode van hooguit twintig jaar.');
      return { van: eigen.van, tot: eigen.tot < vandaag ? eigen.tot : vandaag };
    }
  }
}

/** Een indeling die bij de lengte past: een maand per dag, een kwartaal per week, dan per maand, daarna per kwartaal. */
export function kiesPer(van: IsoDatum, tot: IsoDatum): RapportPer {
  const dagen = dagenVerschil(van, tot) + 1;
  if (dagen <= 45) return 'dag';
  if (dagen <= 120) return 'week';
  if (dagen <= 1100) return 'maand';
  return 'kwartaal';
}

/** ISO-week van een datum: jaar en weeknummer, en de maandag waarop ze begint. */
function isoWeek(datum: IsoDatum): { sleutel: string; maandag: IsoDatum } {
  const [j, m, d] = datum.split('-').map(Number) as [number, number, number];
  const dag = new Date(Date.UTC(j, m - 1, d));
  const weekdag = (dag.getUTCDay() + 6) % 7; // maandag 0
  const maandag = plusDagen(datum, -weekdag);
  const donderdag = new Date(dag);
  donderdag.setUTCDate(dag.getUTCDate() - weekdag + 3);
  const jaar = donderdag.getUTCFullYear();
  const week = Math.floor((donderdag.getTime() - Date.UTC(jaar, 0, 1)) / 86_400_000 / 7) + 1;
  return { sleutel: `${jaar}-W${String(week).padStart(2, '0')}`, maandag };
}

/** De vakken van de tijdas, bijgesneden tot de periode. */
export function maakVakken(van: IsoDatum, tot: IsoDatum, per: RapportPer, vandaag: IsoDatum): Vak[] {
  const vakken: Vak[] = [];
  const voeg = (sleutel: string, begin: IsoDatum, einde: IsoDatum) => {
    const v = begin < van ? van : begin;
    const t = einde > tot ? tot : einde;
    // Lopend: vandaag valt in dit vak, dus het is nog niet af.
    vakken.push({ sleutel, van: v, tot: t, lopend: begin <= vandaag && vandaag <= einde && t >= vandaag });
    if (vakken.length > MAX_VAKKEN)
      throw new HttpFout(400, 'Te veel vakken voor deze periode; kies een grotere indeling.');
  };
  if (per === 'dag') {
    for (let d = van; d <= tot; d = plusDagen(d, 1)) voeg(d, d, d);
  } else if (per === 'week') {
    for (let { maandag, sleutel } = isoWeek(van); maandag <= tot; ) {
      voeg(sleutel, maandag, plusDagen(maandag, 6));
      maandag = plusDagen(maandag, 7);
      sleutel = isoWeek(maandag).sleutel;
    }
  } else {
    const stap = per === 'maand' ? 1 : per === 'kwartaal' ? 3 : 12;
    for (let m = periodeStart(maandVan(van), per); `${m}-01` <= tot; m = plusMaanden(m, stap)) {
      voeg(periodeSleutel(m, per), `${m}-01`, eindeMaand(plusMaanden(m, stap - 1)));
    }
  }
  return vakken;
}

/** Het vak waar een datum in valt; vakken zijn aaneengesloten en oplopend. */
function vakVan(vakken: readonly Vak[], datum: IsoDatum): number {
  let laag = 0;
  let hoog = vakken.length - 1;
  while (laag <= hoog) {
    const midden = (laag + hoog) >> 1;
    const v = vakken[midden];
    if (!v) break;
    if (datum < v.van) hoog = midden - 1;
    else if (datum > v.tot) laag = midden + 1;
    else return midden;
  }
  return -1;
}

interface Deel {
  id: string;
  naam: string;
  bedrag: number;
  aantal: number;
  perVak: number[];
}

function deelSleutel(
  boek: Boek,
  t: Transaction,
  groepeer: RapportGroepeer,
  naam: string,
): { id: string; naam: string } {
  const categorie = boek.categorie(t.category);
  switch (groepeer) {
    case 'groep': {
      const groep = categorie ? boek.groepVan(categorie) || 'Zonder groep' : 'Onbekende groep';
      return { id: `groep:${groep}`, naam: groep };
    }
    case 'categorie':
      return { id: t.category ?? 'onbekend', naam: categorie?.name ?? 'Onbekende categorie' };
    case 'winkel':
      return { id: `winkel:${naam}`, naam };
    case 'rekening':
      return { id: t.account, naam: boek.rekening(t.account)?.name ?? 'Onbekende rekening' };
  }
}

/** De grootste delen als eigen reeks, de rest samen; de reeksen tellen per vak op tot het totaal. */
function reeksenVan(delen: Deel[], aantalVakken: number): RapportReeks[] {
  const eigen = delen.slice(0, MAX_REEKSEN);
  const reeksen: RapportReeks[] = eigen.map((d) => ({ id: d.id, naam: d.naam, rol: 'deel', waarden: d.perVak }));
  const rest = delen.slice(MAX_REEKSEN);
  if (rest.length > 0) {
    const waarden = Array.from({ length: aantalVakken }, (_, i) => rest.reduce((s, d) => s + (d.perVak[i] ?? 0), 0));
    reeksen.push({
      id: 'overig',
      naam: rest.length === 1 ? (rest[0]?.naam ?? 'Overige') : 'Overige',
      rol: 'overig',
      waarden,
    });
  }
  return reeksen;
}

export function bouwRapport(boek: Boek, invoer: RapportVraag): Rapport {
  const soort: RapportSoort = invoer.soort ?? 'uitgaven';
  const periode: RapportPeriode = invoer.periode ?? '6m';
  const groepeer: RapportGroepeer = invoer.groepeer ?? 'groep';
  let { van, tot } = periodeBereik(periode, boek.vandaag, invoer);

  // Niet vóór de eerste gegevens beginnen: lege vakken zouden "niets uitgegeven" suggereren.
  const eerste = soort === 'vermogen' ? eersteMutatie(boek) : boek.eersteBoeking;
  let opmerking: string | null = null;
  if (eerste && van < eerste && tot >= eerste) {
    van = `${maandVan(eerste)}-01` > van ? `${maandVan(eerste)}-01` : van;
    opmerking = `De gegevens beginnen op ${langeDatum(eerste)}.`;
  }
  const per: RapportPer = invoer.per ?? kiesPer(van, tot);
  const leeg = !eerste || tot < eerste;
  const vakken = leeg ? [] : maakVakken(van, tot, per, boek.vandaag);
  const basis = { soort, periode, van, tot, per, groepeer, vandaag: boek.vandaag, vakken };

  if (soort === 'vermogen') return { ...basis, ...vermogenRapport(boek, invoer, vakken, tot, opmerking) };

  const rekeningen = invoer.rekening?.length ? new Set(invoer.rekening) : null;
  const categorieen = invoer.categorie?.length ? new Set(invoer.categorie) : null;
  const winkels = invoer.winkel?.length ? new Set(invoer.winkel) : null;

  const delen = new Map<string, Deel>();
  const perVakIn = new Array<number>(vakken.length).fill(0);
  const perVakUit = new Array<number>(vakken.length).fill(0);
  const inPerCategorie = new Map<string, number>();
  const uitPerCategorie = new Map<string, number>();
  const zonder = { aantal: 0, bedrag: 0 };
  let aantal = 0;
  let aantalIn = 0;

  for (const t of boek.tx) {
    if (t.date < van || t.date > tot) continue;
    if (rekeningen && !rekeningen.has(t.account)) continue;
    const s = boek.soort(t);
    if (s === 'intern') continue;
    if (categorieen && !(t.category && categorieen.has(t.category))) continue;
    const naam = winkels || groepeer === 'winkel' ? maakRij(boek, t).naam : '';
    if (winkels && !winkels.has(naam)) continue;
    const i = vakVan(vakken, t.date);
    if (i < 0) continue;
    if (s === 'geen') {
      if (soort === 'kasstroom' || (soort === 'uitgaven' ? t.amount < 0 : t.amount > 0)) {
        zonder.aantal += 1;
        zonder.bedrag += t.amount;
      }
      continue;
    }
    const categorie = t.category ?? '';
    if (s === 'in') {
      perVakIn[i] = (perVakIn[i] ?? 0) + t.amount;
      inPerCategorie.set(categorie, (inPerCategorie.get(categorie) ?? 0) + t.amount);
    } else {
      perVakUit[i] = (perVakUit[i] ?? 0) - t.amount;
      uitPerCategorie.set(categorie, (uitPerCategorie.get(categorie) ?? 0) - t.amount);
    }
    const telt = soort === 'kasstroom' || (soort === 'uitgaven' ? s === 'uit' : s === 'in');
    if (!telt) continue;
    aantal += 1;
    if (s === 'in') aantalIn += 1;
    if (soort === 'kasstroom') continue;
    const bedrag = s === 'uit' ? -t.amount : t.amount;
    const sleutel = deelSleutel(boek, t, groepeer, naam);
    let d = delen.get(sleutel.id);
    if (!d) {
      d = { ...sleutel, bedrag: 0, aantal: 0, perVak: new Array<number>(vakken.length).fill(0) };
      delen.set(sleutel.id, d);
    }
    d.bedrag += bedrag;
    d.aantal += 1;
    d.perVak[i] = (d.perVak[i] ?? 0) + bedrag;
  }

  if (soort === 'kasstroom') {
    const totIn = perVakIn.reduce((s, x) => s + x, 0);
    const totUit = perVakUit.reduce((s, x) => s + x, 0);
    return {
      ...basis,
      reeksen: [
        { id: 'in', naam: 'Binnen', rol: 'in', waarden: perVakIn },
        { id: 'uit', naam: 'Uit', rol: 'uit', waarden: perVakUit },
        { id: 'over', naam: 'Over', rol: 'over', waarden: perVakIn.map((x, i) => x - (perVakUit[i] ?? 0)) },
      ],
      // Binnen en uit over de hele periode, zodat het scherm niets zelf hoeft op te tellen.
      rijen: [
        { id: 'in', naam: 'Binnen', bedrag: totIn, aantal: aantalIn },
        { id: 'uit', naam: 'Uit', bedrag: totUit, aantal: aantal - aantalIn },
      ],
      totaal: totIn - totUit,
      aantal,
      zonderCategorie: zonder,
      sankey: maakSankey(verdeling(inPerCategorie, boek), verdeling(uitPerCategorie, boek), totIn - totUit),
      opmerking,
    };
  }

  const gesorteerd = [...delen.values()]
    .filter((d) => d.bedrag !== 0 || d.aantal > 0)
    .sort((a, b) => b.bedrag - a.bedrag || a.naam.localeCompare(b.naam, 'nl'));
  return {
    ...basis,
    reeksen: reeksenVan(gesorteerd, vakken.length),
    rijen: gesorteerd.map(({ id, naam, bedrag, aantal: n }) => ({ id, naam, bedrag, aantal: n })),
    totaal: gesorteerd.reduce((s, d) => s + d.bedrag, 0),
    aantal,
    zonderCategorie: zonder,
    sankey: null,
    opmerking,
  };
}

function eersteMutatie(boek: Boek): IsoDatum | null {
  let eerste: IsoDatum | null = null;
  for (const r of bepaalVermogen(boek).rekeningen) {
    for (const t of boek.transactiesVan(r.id)) if (eerste === null || t.date < eerste) eerste = t.date;
  }
  return eerste;
}

/**
 * Bezit, schuld en netto aan het eind van elk vak. Alleen vanaf de dag dat
 * alle gekozen rekeningen bestonden: daarvoor ontbreken er rekeningen in de
 * som, en dat tonen we niet als een lager vermogen.
 */
function vermogenRapport(
  boek: Boek,
  invoer: RapportVraag,
  vakken: readonly Vak[],
  tot: IsoDatum,
  opmerking: string | null,
): Pick<Rapport, 'reeksen' | 'rijen' | 'totaal' | 'aantal' | 'zonderCategorie' | 'sankey' | 'opmerking'> {
  const gekozen = invoer.rekening?.length ? new Set(invoer.rekening) : null;
  const rekeningen = bepaalVermogen(boek).rekeningen.filter((r) => !gekozen || gekozen.has(r.id));
  const eindes = vakken.map((v) => v.tot);

  const standen = rekeningen.map((r) => {
    const tx = [...boek.transactiesVan(r.id)].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const eerste: IsoDatum | null = tx[0]?.date ?? null;
    const perVak: number[] = [];
    let j = 0;
    let saldo = 0;
    let aantal = 0;
    for (const einde of [...eindes, tot]) {
      while (j < tx.length && (tx[j]?.date ?? '') <= einde) {
        saldo += tx[j]?.amount ?? 0;
        aantal += 1;
        j += 1;
      }
      perVak.push(saldo);
    }
    return { r, eerste, eind: perVak.pop() ?? 0, perVak, aantal };
  });
  // De dag waarop de laatste van de gekozen rekeningen zijn eerste boeking kreeg.
  const vanaf = standen.reduce<IsoDatum | null>(
    (v, x) => (x.eerste !== null && (v === null || x.eerste > v) ? x.eerste : v),
    null,
  );
  const bekend = (datum: IsoDatum) => vanaf !== null && datum >= vanaf;

  const bezit = eindes.map((e, i) =>
    bekend(e) ? standen.reduce((s, x) => s + Math.max(x.perVak[i] ?? 0, 0), 0) : null,
  );
  const schuld = eindes.map((e, i) =>
    bekend(e) ? standen.reduce((s, x) => s + Math.min(x.perVak[i] ?? 0, 0), 0) : null,
  );
  const netto = bezit.map((b, i) => (b === null ? null : b + (schuld[i] ?? 0)));
  const kanttekening =
    vanaf && vakken[0] && vakken[0].tot < vanaf
      ? `Het vermogen is pas bekend vanaf ${langeDatum(vanaf)}: toen bestonden alle rekeningen. Eerder verzinnen we niets.`
      : opmerking;

  return {
    reeksen: [
      { id: 'bezit', naam: 'Bezit', rol: 'bezit', waarden: bezit },
      { id: 'schuld', naam: 'Schuld', rol: 'schuld', waarden: schuld },
      { id: 'netto', naam: 'Netto', rol: 'netto', waarden: netto },
    ],
    rijen: standen
      .map((x) => ({ id: x.r.id, naam: x.r.naam, bedrag: x.eind, aantal: x.aantal }))
      .sort((a, b) => b.bedrag - a.bedrag || a.naam.localeCompare(b.naam, 'nl')),
    totaal: bekend(tot) ? standen.reduce((s, x) => s + x.eind, 0) : null,
    aantal: standen.reduce((s, x) => s + x.aantal, 0),
    zonderCategorie: { aantal: 0, bedrag: 0 },
    sankey: null,
    opmerking: kanttekening,
  };
}

/** Centen als "1234,56" of "-12,50": zonder duizendtallen, zodat een spreadsheet het als getal leest. */
export function csvBedrag(centen: number): string {
  const teken = centen < 0 ? '-' : '';
  const heel = Math.abs(centen);
  return `${teken}${Math.floor(heel / 100)},${String(heel % 100).padStart(2, '0')}`;
}

const csvTekst = (tekst: string): string => (/[";\n\r]/.test(tekst) ? `"${tekst.replaceAll('"', '""')}"` : tekst);

/**
 * Het rapport als CSV voor een Nederlandse spreadsheet: puntkomma als
 * scheidingsteken, komma als decimaalteken, UTF-8 met BOM. Eerst de tijdas met
 * de reeksen, daarna de delen met hun totaal.
 */
export function rapportCsv(r: Rapport): string {
  const regels: string[] = [];
  regels.push(['Periode', 'Van', 'Tot', ...r.reeksen.map((s) => s.naam)].map(csvTekst).join(';'));
  r.vakken.forEach((v, i) => {
    regels.push(
      [
        v.sleutel,
        v.van,
        v.tot,
        ...r.reeksen.map((s) => {
          const w = s.waarden[i];
          return w === null || w === undefined ? '' : csvBedrag(w);
        }),
      ]
        .map(csvTekst)
        .join(';'),
    );
  });
  if (r.rijen.length > 0) {
    regels.push('');
    regels.push(['Naam', 'Bedrag', 'Aantal transacties'].join(';'));
    for (const rij of r.rijen) regels.push([csvTekst(rij.naam), csvBedrag(rij.bedrag), String(rij.aantal)].join(';'));
  }
  return `\uFEFF${regels.join('\r\n')}\r\n`;
}
