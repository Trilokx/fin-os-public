/**
 * Inkomsten en uitgaven per maand, het tempo van de lopende maand en de
 * kasstroom van het afgelopen jaar.
 *
 * Alleen transacties van soort `in` en `uit` tellen mee: overboekingen tussen
 * eigen rekeningen, beginsaldi, rekeningen buiten budget en vermogensopbouw
 * niet. "Volle maand" betekent: na de eerste maand met gegevens (die kan
 * halverwege beginnen) en niet de lopende.
 */
import type { Dashboard, Maand } from '@finos/shared';
import type { Boek } from './boek';
import { dagenInMaand, dagVan, maandVan, plusMaanden } from './datum';
import { rond, som, vereist } from './hulp';

export interface MaandTotaal {
  in: number;
  uit: number;
}

export interface MaandAnalyse {
  totalen: Map<Maand, MaandTotaal>;
  /** Uitgegeven per dag van de maand (index 0 is dag 1), positief. */
  uitPerDag: Map<Maand, number[]>;
  /** Zelfde zonder transacties met `#eenmalig`: de basis van elk gemiddelde. */
  gewoon: Map<Maand, MaandTotaal>;
  gewoonUitPerDag: Map<Maand, number[]>;
  /** Aantal eenmalige transacties (inkomsten of uitgaven) per maand. */
  eenmalig: Map<Maand, number>;
  /** Idem, alleen uitgaven: wat het tempo van de uitgaven raakt. */
  eenmaligUit: Map<Maand, number>;
}

function telOp(
  totalen: Map<Maand, MaandTotaal>,
  perDag: Map<Maand, number[]>,
  maand: Maand,
  dag: number,
  bedrag: number,
  inkomen: boolean,
) {
  let totaal = totalen.get(maand);
  if (!totaal) {
    totaal = { in: 0, uit: 0 };
    totalen.set(maand, totaal);
  }
  if (inkomen) {
    totaal.in += bedrag;
    return;
  }
  totaal.uit -= bedrag;
  let dagen = perDag.get(maand);
  if (!dagen) {
    dagen = new Array<number>(dagenInMaand(maand)).fill(0);
    perDag.set(maand, dagen);
  }
  dagen[dag - 1] = vereist(dagen[dag - 1], `dag ${dag} van ${maand}`) - bedrag;
}

export function analyseer(boek: Boek): MaandAnalyse {
  const totalen = new Map<Maand, MaandTotaal>();
  const uitPerDag = new Map<Maand, number[]>();
  const gewoon = new Map<Maand, MaandTotaal>();
  const gewoonUitPerDag = new Map<Maand, number[]>();
  const eenmalig = new Map<Maand, number>();
  const eenmaligUit = new Map<Maand, number>();
  for (const t of boek.tx) {
    const soort = boek.soort(t);
    if (soort !== 'in' && soort !== 'uit') continue;
    const maand = maandVan(t.date);
    const dag = dagVan(t.date);
    telOp(totalen, uitPerDag, maand, dag, t.amount, soort === 'in');
    if (boek.eenmalig(t)) {
      eenmalig.set(maand, (eenmalig.get(maand) ?? 0) + 1);
      if (soort === 'uit') eenmaligUit.set(maand, (eenmaligUit.get(maand) ?? 0) + 1);
    } else telOp(gewoon, gewoonUitPerDag, maand, dag, t.amount, soort === 'in');
  }
  return { totalen, uitPerDag, gewoon, gewoonUitPerDag, eenmalig, eenmaligUit };
}

/** Lopende som van de uitgaven per dag; lengte is het aantal dagen van de maand. */
function cumulatief(perDag: number[] | undefined, dagen: number): number[] {
  const reeks: number[] = [];
  let lopend = 0;
  for (let i = 0; i < dagen; i++) {
    lopend += perDag?.[i] ?? 0;
    reeks.push(lopend);
  }
  return reeks;
}

export function dezeMaand(boek: Boek, analyse: MaandAnalyse): Dashboard['dezeMaand'] {
  const maand = maandVan(boek.vandaag);
  const nu = analyse.totalen.get(maand) ?? { in: 0, uit: 0 };
  const dagenIn = dagenInMaand(maand);
  const dagNu = dagVan(boek.vandaag);
  const eersteMaand = boek.eersteBoeking ? maandVan(boek.eersteBoeking) : null;

  const voor = [1, 2, 3].map((n) => plusMaanden(maand, -n)).filter((m) => eersteMaand !== null && m > eersteMaand);
  let gemiddelde: number[] | null = null;
  if (voor.length > 0) {
    // Het gemiddelde zonder eenmalige uitgaven: een uitschieter vertekent de gewone maand niet.
    const reeksen = voor.map((m) => cumulatief(analyse.gewoonUitPerDag.get(m), dagenInMaand(m)));
    gemiddelde = Array.from({ length: dagenIn }, (_, i) =>
      rond(som(reeksen.map((r) => vereist(r[Math.min(i, r.length - 1)], 'cumulatieve uitgaven'))) / reeksen.length),
    );
  }

  return {
    maand,
    inkomen: nu.in,
    uitgaven: nu.uit,
    over: nu.in - nu.uit,
    tempo: {
      dagenInMaand: dagenIn,
      dagNu,
      dezeMaand: cumulatief(analyse.uitPerDag.get(maand), dagenIn).slice(0, dagNu),
      gemiddelde,
      gemiddeldeMaanden: voor.length,
      eenmalig: voor.reduce((som, m) => som + (analyse.eenmaligUit.get(m) ?? 0), 0),
    },
  };
}

export function kasstroom(boek: Boek, analyse: MaandAnalyse): Dashboard['kasstroom'] {
  const huidig = maandVan(boek.vandaag);
  const eersteMaand = boek.eersteBoeking ? maandVan(boek.eersteBoeking) : null;
  const maanden = Array.from({ length: 12 }, (_, i) => plusMaanden(huidig, i - 11))
    .filter((m) => eersteMaand !== null && m >= eersteMaand)
    .map((m) => {
      const t = analyse.totalen.get(m) ?? { in: 0, uit: 0 };
      return { m, in: t.in, uit: t.uit, over: t.in - t.uit, lopend: m === huidig };
    });
  const volle = maanden.filter((x) => !x.lopend && eersteMaand !== null && x.m > eersteMaand);
  const gewoonOver = (m: Maand) => {
    const g = analyse.gewoon.get(m) ?? { in: 0, uit: 0 };
    return g.in - g.uit;
  };
  return {
    maanden,
    samenvatting: {
      volleMaanden: volle.length,
      // Het gemiddelde zonder eenmalige transacties; de maanden zelf tonen wat er werkelijk gebeurde.
      gemiddeldOver: volle.length > 0 ? rond(som(volle.map((x) => gewoonOver(x.m))) / volle.length) : null,
      eenmalig: som(volle.map((x) => analyse.eenmalig.get(x.m) ?? 0)),
      maandenTekort: volle.filter((x) => x.over < 0).length,
    },
  };
}
