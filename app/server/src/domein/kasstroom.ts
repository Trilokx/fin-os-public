/**
 * Kasstroom: wat er binnenkwam en wat eruit ging, per maand, kwartaal of jaar,
 * met de verdeling over groepen en categorieën, de grootste bestemmingen en
 * een sankey van inkomen naar bestemming.
 *
 * Zelfde regels als het Dashboard (`maanden.ts`): alleen transacties van soort
 * `in` en `uit` tellen; overboekingen, beginsaldi, rekeningen buiten budget en
 * vermogensopbouw niet. Transacties zonder categorie tellen nergens mee en
 * worden apart genoemd, zodat duidelijk is wat er nog ontbreekt.
 */
import type {
  Kasstroom,
  KasstroomPer,
  KasstroomPeriode,
  KasstroomVraag,
  Maand,
  Sankey,
  VerdelingGroep,
} from '@finos/shared';
import { HttpFout } from '../fout';
import type { Boek } from './boek';
import { dagenInMaand, maandVan, plusMaanden } from './datum';
import { rond } from './hulp';
import { maakRij } from './transacties';
import { ONBEKENDE_TEGENPARTIJ } from './winkel';

/** Zoveel perioden passen hooguit in één vraag: genoeg voor elk scherm, en geen onbegrensd werk. */
const MAX_PERIODEN: Record<KasstroomPer, number> = { maand: 60, kwartaal: 40, jaar: 20 };
const STANDAARD_AANTAL: Record<KasstroomPer, number> = { maand: 12, kwartaal: 8, jaar: 5 };
const MAX_WINKELS = 12;
/** Zoveel bestemmingen krijgen een eigen stroom in de sankey; de rest wordt samen "Overige uitgaven". */
const MAX_BESTEMMINGEN = 6;

const MAANDEN_PER: Record<KasstroomPer, number> = { maand: 1, kwartaal: 3, jaar: 12 };

/** De eerste maand van de periode waar `maand` in valt. */
export function periodeStart(maand: Maand, per: KasstroomPer): Maand {
  if (per === 'maand') return maand;
  const jaar = maand.slice(0, 4);
  if (per === 'jaar') return `${jaar}-01`;
  const m = Number(maand.slice(5, 7));
  const eerste = Math.floor((m - 1) / 3) * 3 + 1;
  return `${jaar}-${String(eerste).padStart(2, '0')}`;
}

export function periodeSleutel(start: Maand, per: KasstroomPer): string {
  if (per === 'maand') return start;
  if (per === 'jaar') return start.slice(0, 4);
  return `${start.slice(0, 4)}-K${Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1}`;
}

export const spaarquote = (inkomen: number, over: number): number | null =>
  inkomen > 0 ? rond((over * 1000) / inkomen) / 10 : null;

interface Bereik {
  van: Maand;
  tot: Maand;
  starts: Maand[];
}

/** Het bereik in hele perioden, ingekort tot de maanden waarin gegevens kunnen staan. */
function bepaalBereik(vraag: KasstroomVraag, per: KasstroomPer, huidig: Maand, eerste: Maand): Bereik | null {
  const stap = MAANDEN_PER[per];
  if (vraag.van && vraag.tot && vraag.van > vraag.tot) throw new HttpFout(400, 'Het bereik begint na het einde.');
  if (vraag.van && vraag.van > huidig) throw new HttpFout(400, 'Het bereik begint na deze maand.');
  const tot = periodeStart(vraag.tot && vraag.tot < huidig ? vraag.tot : huidig, per);
  let van = periodeStart(vraag.van ?? plusMaanden(tot, -(STANDAARD_AANTAL[per] - 1) * stap), per);
  const eersteStart = periodeStart(eerste, per);
  if (van < eersteStart) van = eersteStart;
  // Het hele gevraagde bereik ligt vóór de eerste gegevens.
  if (tot < van) return null;
  const starts: Maand[] = [];
  for (let m = van; m <= tot; m = plusMaanden(m, stap)) {
    starts.push(m);
    if (starts.length > MAX_PERIODEN[per]) {
      throw new HttpFout(400, `Te veel perioden; kies hooguit ${MAX_PERIODEN[per]}.`);
    }
  }
  return { van, tot: plusMaanden(tot, stap - 1), starts };
}

/** Bedragen per sleutel optellen. */
function tel<K>(kaart: Map<K, number>, sleutel: K, bedrag: number): void {
  kaart.set(sleutel, (kaart.get(sleutel) ?? 0) + bedrag);
}

const volgorde = (
  a: { bedrag: number; naam?: string; groep?: string },
  b: { bedrag: number; naam?: string; groep?: string },
) => b.bedrag - a.bedrag || (a.naam ?? a.groep ?? '').localeCompare(b.naam ?? b.groep ?? '', 'nl');

export function verdeling(perCategorie: Map<string, number>, boek: Boek): VerdelingGroep[] {
  const groepen = new Map<string, VerdelingGroep>();
  for (const [id, bedrag] of perCategorie) {
    if (bedrag === 0) continue;
    const categorie = boek.categorie(id);
    const naam = categorie ? boek.groepVan(categorie) || 'Zonder groep' : 'Onbekende groep';
    const g = groepen.get(naam) ?? { groep: naam, bedrag: 0, categorieen: [] };
    g.bedrag += bedrag;
    g.categorieen.push({ id, naam: categorie?.name ?? 'Onbekende categorie', bedrag });
    groepen.set(naam, g);
  }
  const lijst = [...groepen.values()];
  for (const g of lijst) g.categorieen.sort(volgorde);
  return lijst.sort(volgorde);
}

/**
 * Van inkomen naar bestemming. Een stroom is altijd positief: een inkomsten-
 * categorie die per saldo geld kostte staat aan de uitgavenkant, een
 * uitgavengroep die per saldo geld opleverde (teruggaven) aan de inkomstenkant.
 * Zo is wat erin gaat precies gelijk aan wat eruit gaat, en het verschil is
 * "Over" of "Tekort": het `over` van het bereik.
 */
export function maakSankey(inkomsten: VerdelingGroep[], uitgaven: VerdelingGroep[], over: number): Sankey {
  const knopen: Sankey['knopen'] = [{ id: 'totaal', naam: 'Inkomen', soort: 'totaal' }];
  const stromen: Sankey['stromen'] = [];
  const bron = (id: string, naam: string, bedrag: number) => {
    knopen.push({ id, naam, soort: 'in' });
    stromen.push({ van: id, naar: 'totaal', bedrag });
  };
  const doel = (id: string, naam: string, bedrag: number) => {
    knopen.push({ id, naam, soort: 'uit' });
    stromen.push({ van: 'totaal', naar: id, bedrag });
  };
  for (const g of inkomsten)
    for (const c of g.categorieen) {
      if (c.bedrag > 0) bron(`in:${c.id}`, c.naam, c.bedrag);
      else if (c.bedrag < 0) doel(`in:${c.id}`, c.naam, -c.bedrag);
    }
  // Veel kleine stromen maken de sankey onleesbaar; de volledige verdeling staat in de lijst ernaast.
  const positief = uitgaven.filter((g) => g.bedrag > 0);
  for (const g of positief.slice(0, MAX_BESTEMMINGEN)) doel(`uit:${g.groep}`, g.groep, g.bedrag);
  const rest = positief.slice(MAX_BESTEMMINGEN).reduce((s, g) => s + g.bedrag, 0);
  if (rest > 0) doel('uit:overig', 'Overige uitgaven', rest);
  for (const g of uitgaven) if (g.bedrag < 0) bron(`uit:${g.groep}`, g.groep, -g.bedrag);
  if (over > 0) {
    knopen.push({ id: 'over', naam: 'Over', soort: 'over' });
    stromen.push({ van: 'totaal', naar: 'over', bedrag: over });
  } else if (over < 0) {
    knopen.push({ id: 'tekort', naam: 'Tekort', soort: 'tekort' });
    stromen.push({ van: 'tekort', naar: 'totaal', bedrag: -over });
  }
  return stromen.length > 0 ? { knopen, stromen } : { knopen: [], stromen: [] };
}

export function bouwKasstroom(boek: Boek, vraag: KasstroomVraag): Kasstroom {
  const per = vraag.per ?? 'maand';
  const huidig = maandVan(boek.vandaag);
  const eersteMaand = boek.eersteBoeking ? maandVan(boek.eersteBoeking) : null;
  const leeg: Kasstroom = {
    per,
    vandaag: boek.vandaag,
    eersteMaand,
    van: null,
    tot: null,
    perioden: [],
    totaal: { in: 0, uit: 0, over: 0, spaarquote: null },
    gemiddeld: null,
    uitgaven: [],
    inkomsten: [],
    zonderCategorie: { aantal: 0, bedrag: 0 },
    winkels: [],
    sankey: { knopen: [], stromen: [] },
  };
  if (!eersteMaand) return leeg;
  const bereik = bepaalBereik(vraag, per, huidig, eersteMaand);
  if (!bereik) return leeg;

  const perPeriode = new Map<Maand, { in: number; uit: number }>(bereik.starts.map((s) => [s, { in: 0, uit: 0 }]));
  // Zonder `#eenmalig`, voor het gemiddelde; en hoeveel er per periode buiten bleef.
  const gewoon = new Map<Maand, { in: number; uit: number; eenmalig: number }>(
    bereik.starts.map((s) => [s, { in: 0, uit: 0, eenmalig: 0 }]),
  );
  const uitPerCategorie = new Map<string, number>();
  const inPerCategorie = new Map<string, number>();
  const winkels = new Map<string, { bedrag: number; aantal: number }>();
  const zonder = { aantal: 0, bedrag: 0 };

  for (const t of boek.tx) {
    const maand = maandVan(t.date);
    if (maand < bereik.van || maand > bereik.tot) continue;
    const soort = boek.soort(t);
    if (soort === 'geen') {
      zonder.aantal += 1;
      zonder.bedrag += t.amount;
      continue;
    }
    if (soort !== 'in' && soort !== 'uit') continue;
    const totaal = perPeriode.get(periodeStart(maand, per));
    const zonderEenmalig = gewoon.get(periodeStart(maand, per));
    if (!totaal || !zonderEenmalig) continue;
    if (boek.eenmalig(t)) zonderEenmalig.eenmalig += 1;
    else if (soort === 'in') zonderEenmalig.in += t.amount;
    else zonderEenmalig.uit -= t.amount;
    // Een transactie van soort in of uit heeft altijd een categorie (anders was ze `geen`).
    const categorie = t.category ?? '';
    if (soort === 'in') {
      totaal.in += t.amount;
      tel(inPerCategorie, categorie, t.amount);
      continue;
    }
    totaal.uit -= t.amount;
    tel(uitPerCategorie, categorie, -t.amount);
    const naam = maakRij(boek, t).naam;
    // Alles zonder bekende tegenpartij op één hoop zou een schijnwinkel zijn.
    if (naam === ONBEKENDE_TEGENPARTIJ) continue;
    const w = winkels.get(naam) ?? { bedrag: 0, aantal: 0 };
    w.bedrag -= t.amount;
    w.aantal += 1;
    winkels.set(naam, w);
  }

  const perioden: KasstroomPeriode[] = bereik.starts.map((start) => {
    const t = perPeriode.get(start) ?? { in: 0, uit: 0 };
    const einde = plusMaanden(start, MAANDEN_PER[per] - 1);
    const lopend = start <= huidig && huidig <= einde;
    const over = t.in - t.uit;
    return {
      sleutel: periodeSleutel(start, per),
      van: `${start}-01`,
      tot: `${einde}-${String(dagenInMaand(einde)).padStart(2, '0')}`,
      in: t.in,
      uit: t.uit,
      over,
      spaarquote: spaarquote(t.in, over),
      lopend,
      volledig: !lopend && start > eersteMaand,
    };
  });

  const totIn = perioden.reduce((s, p) => s + p.in, 0);
  const totUit = perioden.reduce((s, p) => s + p.uit, 0);
  const volle = perioden
    .filter((p) => p.volledig)
    .map((p) => gewoon.get(periodeStart(p.van.slice(0, 7), per)) ?? { in: 0, uit: 0, eenmalig: 0 });
  const gemiddeld =
    volle.length > 0
      ? {
          perioden: volle.length,
          in: rond(volle.reduce((s, p) => s + p.in, 0) / volle.length),
          uit: rond(volle.reduce((s, p) => s + p.uit, 0) / volle.length),
          over: rond(volle.reduce((s, p) => s + (p.in - p.uit), 0) / volle.length),
          eenmalig: volle.reduce((s, p) => s + p.eenmalig, 0),
        }
      : null;

  const uitgaven = verdeling(uitPerCategorie, boek);
  const inkomsten = verdeling(inPerCategorie, boek);
  return {
    per,
    vandaag: boek.vandaag,
    eersteMaand,
    van: bereik.van,
    tot: bereik.tot,
    perioden,
    totaal: { in: totIn, uit: totUit, over: totIn - totUit, spaarquote: spaarquote(totIn, totIn - totUit) },
    gemiddeld,
    uitgaven,
    inkomsten,
    zonderCategorie: zonder,
    winkels: [...winkels.entries()]
      .map(([naam, w]) => ({ naam, ...w }))
      .filter((w) => w.bedrag > 0)
      .sort(volgorde)
      .slice(0, MAX_WINKELS),
    sankey: maakSankey(inkomsten, uitgaven, totIn - totUit),
  };
}
