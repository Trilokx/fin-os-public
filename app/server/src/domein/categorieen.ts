/**
 * Uitgaven per categorie deze maand, naast wat je in een gewone maand tot
 * dezelfde dag uitgaf. Vergelijken tot dezelfde dag is eerlijk: op de tiende
 * naast een hele maand kijken zou elke categorie "laag" laten lijken.
 *
 * Alleen uitgaven tellen (`soort` uit), zoals overal. Geld dat naar sparen of
 * pensioen gaat is geen uitgave en staat er dus niet tussen.
 */
import type { Dashboard, Maand } from '@finos/shared';
import type { Boek } from './boek';
import { dagVan, maandVan, plusMaanden } from './datum';
import { rond } from './hulp';
import type { MaandAnalyse } from './maanden';

const MAX_RIJEN = 6;

type Categorieen = Dashboard['categorieen'];

export function categorieVergelijking(boek: Boek, analyse: MaandAnalyse): Categorieen {
  const maand = maandVan(boek.vandaag);
  const dagNu = dagVan(boek.vandaag);
  const eersteMaand = boek.eersteBoeking ? maandVan(boek.eersteBoeking) : null;
  // Zelfde keuze van maanden als het tempo op het Dashboard: geen maand vóór de eerste met gegevens.
  const voor: Maand[] = [1, 2, 3]
    .map((n) => plusMaanden(maand, -n))
    .filter((m) => eersteMaand !== null && m > eersteMaand);
  const meetellen = new Set<Maand>([maand, ...voor]);

  const perMaand = new Map<Maand, Map<string, number>>();
  for (const t of boek.tx) {
    if (boek.soort(t) !== 'uit' || !t.category) continue;
    const m = maandVan(t.date);
    if (!meetellen.has(m) || dagVan(t.date) > dagNu) continue;
    // Een eenmalige uitgave telt in deze maand wel, maar niet in het gemiddelde van eerdere maanden.
    if (m !== maand && boek.eenmalig(t)) continue;
    let perCategorie = perMaand.get(m);
    if (!perCategorie) {
      perCategorie = new Map();
      perMaand.set(m, perCategorie);
    }
    perCategorie.set(t.category, (perCategorie.get(t.category) ?? 0) - t.amount);
  }

  const nu = perMaand.get(maand) ?? new Map<string, number>();
  const ids = new Set<string>(nu.keys());
  for (const m of voor) for (const id of perMaand.get(m)?.keys() ?? []) ids.add(id);

  const rijen = [...ids]
    .map((id) => {
      const categorie = boek.categorie(id);
      const dezeMaand = nu.get(id) ?? 0;
      const gemiddeld =
        voor.length > 0 ? rond(voor.reduce((som, m) => som + (perMaand.get(m)?.get(id) ?? 0), 0) / voor.length) : null;
      return {
        id,
        naam: categorie?.name ?? 'Onbekende categorie',
        groep: categorie ? boek.groepVan(categorie) : '',
        dezeMaand,
        gemiddeld,
      };
    })
    .filter((r) => r.dezeMaand !== 0 || (r.gemiddeld ?? 0) !== 0)
    .sort(
      (a, b) =>
        b.dezeMaand - a.dezeMaand || (b.gemiddeld ?? 0) - (a.gemiddeld ?? 0) || a.naam.localeCompare(b.naam, 'nl'),
    )
    .slice(0, MAX_RIJEN);

  const totaal = analyse.totalen.get(maand)?.uit ?? 0;
  const inRijen = rijen.reduce((som, r) => som + r.dezeMaand, 0);
  return { maand, gemiddeldeMaanden: voor.length, rijen, overig: totaal - inRijen };
}
