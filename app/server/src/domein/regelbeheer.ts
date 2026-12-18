/**
 * Het overzicht van alle regels en het proberen van een aangepaste regel,
 * zonder iets te wijzigen. Vastleggen gebeurt in `schrijven.ts`.
 */
import type { RegelProef, RegelProefInvoer, RegelRij, Regels, RegelVoorbeeld } from '@finos/shared';
import type { Boek } from './boek';
import { maandVan, plusMaanden } from './datum';
import {
  beschrijf,
  bewerkbareVoorwaarde,
  geraakt,
  patroon,
  type RuweRegel,
  regelCategorie,
  regelToets,
} from './regelmodel';
import { maakRij } from './transacties';
import type { Transaction } from './types';

const FASE = { pre: 'voor', post: 'na' } as const;
const VOORBEELDEN = 8;

export function regelsOverzicht(boek: Boek, ruwe: readonly RuweRegel[]): Regels {
  const sinds = `${plusMaanden(maandVan(boek.vandaag), -11)}-01`;
  const regels: RegelRij[] = ruwe.map((r) => {
    const toets = regelToets(r);
    const categorieId = regelCategorie(r);
    const bewerk = bewerkbareVoorwaarde(r);
    const geldig = r.conditions.every((c) => c.op !== 'matches' || typeof c.value !== 'string' || patroon(c.value));
    const raak = toets ? geraakt(boek, toets) : [];
    return {
      id: r.id,
      fase: r.stage ? FASE[r.stage] : 'normaal',
      beschrijving: beschrijf(r),
      categorieId,
      categorie: categorieId ? (boek.categorie(categorieId)?.name ?? null) : null,
      bewerkbaar: bewerk ? { veld: bewerk.veld, op: bewerk.op, waarde: bewerk.waarde } : null,
      beoordeelbaar: toets !== null,
      geldig,
      geraakt: raak.length,
      recent: raak.filter((t) => t.date >= sinds).length,
      laatste: raak[0]?.date ?? null,
      anders: categorieId ? raak.filter((t) => boek.categorie(t.category) && t.category !== categorieId).length : 0,
    };
  });
  regels.sort(
    (a, b) =>
      (a.categorie ?? '~').localeCompare(b.categorie ?? '~', 'nl') ||
      a.beschrijving.localeCompare(b.beschrijving, 'nl'),
  );
  return {
    regels,
    samenvatting: {
      totaal: regels.length,
      nietRecent: regels.filter((r) => r.beoordeelbaar && r.geldig && r.recent === 0).length,
      ongeldig: regels.filter((r) => !r.geldig).length,
      nietBeoordeelbaar: regels.filter((r) => !r.beoordeelbaar).length,
    },
  };
}

/** Andere regels (elke vorm) die al minstens één van deze transacties raken. */
export function overlap(
  boek: Boek,
  ruwe: readonly RuweRegel[],
  raak: readonly Transaction[],
  behalve: string | null,
): RegelVoorbeeld['overlap'] {
  if (raak.length === 0) return [];
  const uit: RegelVoorbeeld['overlap'] = [];
  for (const r of ruwe) {
    if (r.id === behalve) continue;
    const toets = regelToets(r);
    if (!toets || !raak.some(toets)) continue;
    const c = regelCategorie(r);
    uit.push({ id: r.id, beschrijving: beschrijf(r), categorie: c ? (boek.categorie(c)?.name ?? null) : null });
  }
  return uit;
}

/** Wat een (aangepaste) tekstregel zou raken; de bedragvoorwaarden van de bestaande regel blijven meedoen. */
export function regelProef(boek: Boek, ruwe: readonly RuweRegel[], invoer: RegelProefInvoer): RegelProef {
  const basis = invoer.id ? ruwe.find((r) => r.id === invoer.id) : undefined;
  const nieuw = proefRegel(basis, invoer);
  const geldig = invoer.op !== 'matches' || patroon(invoer.waarde) !== null;
  const toets = regelToets(nieuw);
  const raak = geldig && toets ? geraakt(boek, toets) : [];
  let zonder = 0;
  let anders = 0;
  let gelijk = 0;
  for (const t of raak) {
    if (!boek.categorie(t.category)) zonder++;
    else if (t.category === invoer.categorie) gelijk++;
    else anders++;
  }
  return {
    geldig,
    totaal: raak.length,
    zonderCategorie: zonder,
    anders,
    gelijk,
    voorbeelden: raak.slice(0, VOORBEELDEN).map((t) => maakRij(boek, t)),
    overlap: overlap(boek, ruwe, raak, invoer.id),
  };
}

/**
 * De regel met de nieuwe tekstvoorwaarde en categorie. Bij een bestaande
 * regel blijft de rest (fase, bedragvoorwaarden) staan; anders een nieuwe
 * regel op de omschrijving.
 */
export function proefRegel(basis: RuweRegel | undefined, invoer: Omit<RegelProefInvoer, 'id'>): RuweRegel {
  const actie = { op: 'set', field: 'category', value: invoer.categorie };
  const bewerk = basis ? bewerkbareVoorwaarde(basis) : null;
  if (basis && bewerk) {
    return {
      ...basis,
      conditions: basis.conditions.map((c, i) =>
        i === bewerk.index ? { ...c, op: invoer.op, value: invoer.waarde } : c,
      ),
      actions: [actie],
    };
  }
  return {
    id: basis?.id ?? 'proef',
    stage: null,
    conditionsOp: 'and',
    conditions: [{ field: 'imported_payee', op: invoer.op, value: invoer.waarde }],
    actions: [actie],
  };
}
