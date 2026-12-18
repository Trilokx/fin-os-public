/**
 * De kalender: per dag van een maand wat er binnenkwam en uitging, het saldo
 * van de betaalrekeningen aan het eind van de dag, en voor de komende dagen
 * de verwachting (dezelfde projectie als de vooruitblik: vaste posten op hun
 * datum en gewone uitgaven gelijk verdeeld). Zo zie je wanneer het krap wordt.
 */
import type { IsoDatum, Kalender } from '@finos/shared';
import type { Boek } from './boek';
import { dagenInMaand, maandVan, plusMaanden } from './datum';
import type { Oordelen } from './terugkerend';
import { vooruitblikDagen } from './vooruitblik';

export function bouwKalender(boek: Boek, oordelen: Oordelen, maand: string): Kalender {
  const betaal = new Set(boek.indeling.betalen.flatMap((n) => boek.rekeningVanNaam(n)?.id ?? []));
  const begin = `${maand}-01`;
  const aantal = dagenInMaand(maand);
  const datums = Array.from({ length: aantal }, (_, i) => `${maand}-${String(i + 1).padStart(2, '0')}` as IsoDatum);

  const perDag = new Map<IsoDatum, { in: number; uit: number; aantal: number; mutatie: number }>();
  let saldo = 0;
  for (const t of boek.tx) {
    if (t.date < begin) {
      if (betaal.has(t.account)) saldo += t.amount;
      continue;
    }
    if (t.date > (datums.at(-1) as IsoDatum)) continue;
    const dag = perDag.get(t.date) ?? { in: 0, uit: 0, aantal: 0, mutatie: 0 };
    const soort = boek.soort(t);
    if (soort === 'in') dag.in += t.amount;
    if (soort === 'uit') dag.uit -= t.amount;
    if (soort !== 'intern' || betaal.has(t.account)) dag.aantal += 1;
    if (betaal.has(t.account)) dag.mutatie += t.amount;
    perDag.set(t.date, dag);
  }

  const dagenVooruit = vooruitblikDagen(boek, oordelen);
  const projectie = new Map(dagenVooruit.map((d) => [d.datum, d]));
  let laagste: Kalender['laagste'] = null;
  const dagen = datums.map((datum) => {
    const d = perDag.get(datum) ?? { in: 0, uit: 0, aantal: 0, mutatie: 0 };
    const toekomst = datum > boek.vandaag;
    const p = projectie.get(datum);
    let eind: number | null;
    if (!toekomst) {
      saldo += d.mutatie;
      eind = saldo;
    } else {
      eind = p ? p.saldo : null;
    }
    if (eind !== null && (laagste === null || eind < laagste.saldo)) {
      laagste = { saldo: eind, datum, geschat: toekomst };
    }
    return {
      datum,
      in: d.in,
      uit: d.uit,
      aantal: d.aantal,
      saldo: eind,
      geschat: toekomst,
      verwacht: toekomst || datum === boek.vandaag ? (p?.verwacht ?? []) : [],
    };
  });

  const eerste = boek.eersteBoeking;
  const vorige = plusMaanden(maand, -1);
  const volgende = plusMaanden(maand, 1);
  return {
    maand,
    vandaag: boek.vandaag,
    vorige: eerste && maandVan(eerste) <= vorige ? vorige : null,
    // Verder vooruit dan de projectie (30 dagen) valt er niets te tonen.
    volgende: volgende <= maandVan(dagenVooruit.at(-1)?.datum ?? boek.vandaag) ? volgende : null,
    dagen,
    totaal: {
      in: dagen.reduce((s, d) => s + (d.geschat ? 0 : d.in), 0),
      uit: dagen.reduce((s, d) => s + (d.geschat ? 0 : d.uit), 0),
    },
    laagste,
  };
}
