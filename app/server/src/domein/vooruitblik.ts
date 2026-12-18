/**
 * Vooruitblik: wat er de komende 30 dagen op de betaalrekeningen gebeurt, als
 * de vaste lasten en inkomsten komen zoals Terugkerend ze verwacht en de
 * gewone uitgaven doorlopen zoals de laatste zes volle maanden. Een schatting,
 * geen belofte: eenmalige posten tellen niet mee, en wat je niet bevestigde of
 * negeerde in Terugkerend telt zoals het daar staat.
 */
import type { IsoDatum, Vooruitblik } from '@finos/shared';
import type { Boek } from './boek';
import { maandVan, plusDagen, plusMaanden } from './datum';
import { rond } from './hulp';
import { analyseer } from './maanden';
import { herkenTerugkerend, type Oordelen } from './terugkerend';

const DAGEN = 30;

/** Eén dag van de projectie: het verwachte saldo van de betaalrekeningen aan het eind van de dag en de vaste posten. */
export interface VooruitblikDag {
  datum: IsoDatum;
  saldo: number;
  verwacht: { naam: string; bedrag: number }[];
}

const laatsteDagen = new WeakMap<Boek, VooruitblikDag[]>();

/** De projectie per dag, vandaag tot en met over 30 dagen (dezelfde als de vooruitblik). */
export function vooruitblikDagen(boek: Boek, oordelen: Oordelen = new Map()): VooruitblikDag[] {
  // Altijd opnieuw: een ander oordeel over een reeks verandert de verwachting.
  bouwVooruitblik(boek, oordelen);
  return laatsteDagen.get(boek) ?? [];
}

export function bouwVooruitblik(boek: Boek, oordelen: Oordelen = new Map()): Vooruitblik {
  const maand = maandVan(boek.vandaag);
  const zes = Array.from({ length: 6 }, (_, i) => plusMaanden(maand, i - 6));
  const eersteMaand = boek.tx.reduce<string | null>((m, t) => (m === null || t.date < m ? t.date : m), null);
  const meetellen = eersteMaand ? zes.filter((m) => m > maandVan(eersteMaand)) : [];

  // Een gewone maand (zonder #eenmalig), over alle rekeningen.
  const analyse = analyseer(boek);
  const gem = (kies: (t: { in: number; uit: number }) => number) =>
    meetellen.length === 0
      ? null
      : rond(meetellen.reduce((s, m) => s + kies(analyse.gewoon.get(m) ?? { in: 0, uit: 0 }), 0) / meetellen.length);
  const gemIn = gem((t) => t.in);
  const gemUit = gem((t) => t.uit);

  // De betaalrekeningen: daar komen salaris en vaste lasten binnen en gaan ze eraf.
  const betaal = new Set(boek.indeling.betalen.flatMap((n) => boek.rekeningVanNaam(n)?.id ?? []));
  const nu = [...betaal].reduce((s, id) => s + boek.saldo(id), 0);
  const t = herkenTerugkerend(boek, oordelen);
  const opBetaal = new Map(t.reeksen.map((r) => [r.sleutel, betaal.has(r.rekeningId)]));

  // Gewone uitgaven van de betaalrekeningen per maand, min wat daarvan vaste lasten zijn.
  const begin = `${zes[0]}-01`;
  const eind = `${maand}-01`;
  const betaalUit = boek.tx
    .filter(
      (x) =>
        betaal.has(x.account) &&
        x.date >= begin &&
        x.date < eind &&
        maandVan(x.date) >= (meetellen[0] ?? maand) &&
        boek.soort(x) === 'uit' &&
        !boek.eenmalig(x),
    )
    .reduce((s, x) => s - x.amount, 0);
  const vastBetaalUit = t.reeksen
    .filter((r) => r.richting === 'uit' && !r.sparen && betaal.has(r.rekeningId) && r.status === 'actief')
    .reduce((s, r) => s + r.perMaand, 0);
  const flexPerMaand = meetellen.length === 0 ? 0 : Math.max(0, rond(betaalUit / meetellen.length) - vastBetaalUit);

  // Dag voor dag: vaste posten op hun verwachte datum, gewone uitgaven gelijk verdeeld.
  const tot = plusDagen(boek.vandaag, DAGEN);
  const posten = t.komend.filter((k) => k.datum <= tot && opBetaal.get(k.sleutel));
  let saldo = nu;
  let laagste = nu;
  let laagsteOp: IsoDatum = boek.vandaag;
  let vastIn = 0;
  let vastUit = 0;
  const dagen: VooruitblikDag[] = [];
  for (let d = 0; d <= DAGEN; d++) {
    const dag = plusDagen(boek.vandaag, d);
    if (d > 0) saldo -= flexPerMaand / DAGEN;
    const vandaagVerwacht: VooruitblikDag['verwacht'] = [];
    for (const k of posten) {
      // Een gemiste post verwachten we alsnog vandaag.
      const op = k.datum < boek.vandaag ? boek.vandaag : k.datum;
      if (op !== dag) continue;
      saldo += k.bedrag;
      vandaagVerwacht.push({ naam: k.naam, bedrag: k.bedrag });
      if (k.bedrag > 0) vastIn += k.bedrag;
      else vastUit -= k.bedrag;
    }
    dagen.push({ datum: dag, saldo: rond(saldo), verwacht: vandaagVerwacht });
    if (saldo < laagste) {
      laagste = saldo;
      laagsteOp = dag;
    }
  }
  laatsteDagen.set(boek, dagen);

  return {
    vandaag: boek.vandaag,
    gewoneMaand:
      gemIn === null || gemUit === null
        ? null
        : { in: gemIn, uit: gemUit, over: gemIn - gemUit, maanden: meetellen.length },
    betaal: {
      nu,
      laagste: rond(laagste),
      laagsteOp,
      over30: rond(saldo),
      vastIn,
      vastUit,
      gewoneUitgaven: rond((flexPerMaand / DAGEN) * DAGEN),
      posten: posten.length,
    },
  };
}
