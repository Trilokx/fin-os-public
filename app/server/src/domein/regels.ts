/**
 * Regels die transacties een categorie geven: "bevat deze tekst in de
 * omschrijving van de bank, dan deze categorie". Alleen de voorbeeldkant staat
 * hier: wat een regel zou raken, zodat je ziet wat je doet voordat je het
 * doet. Het vastleggen in Actual gebeurt in `schrijven.ts`.
 *
 * Actual bepaalt zelf wat een regel bij een nieuwe transactie doet. De
 * voorwaarde "bevat" is daar een gewone deelstring zonder letterverschil
 * (`rules/condition.ts`), en precies zo zoeken we hier.
 */
import type { RegelVoorbeeld, Toepassen } from '@finos/shared';
import type { Boek } from './boek';
import { overlap } from './regelbeheer';
import type { RuweRegel } from './regelmodel';
import { maakRij } from './transacties';
import type { Transaction } from './types';

/** Een eenvoudige regel in Actual: één voorwaarde op de bankomschrijving en één categorie. */
export interface RegelInfo {
  id: string;
  /** De tekst waarop de regel zoekt. */
  tekst: string;
  categorie: string | null;
}

/** Zoveel raakvlakken tonen we bij een voorbeeld: genoeg om te herkennen wat je raakt. */
const VOORBEELDEN = 8;

/** Bevat de omschrijving van de bank deze tekst, zonder onderscheid tussen hoofd- en kleine letters. */
export const komtOvereen = (t: Transaction, tekst: string): boolean =>
  (t.imported_payee ?? '').toLowerCase().includes(tekst.toLowerCase());

/** Nieuwste eerst, zoals in de lijst. */
const nieuwsteEerst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || (b.sort_order ?? 0) - (a.sort_order ?? 0);

/** Alle bestaande transacties die de tekst bevatten en een categorie kunnen krijgen. */
export function raakvlakken(boek: Boek, tekst: string): Transaction[] {
  return boek.tx.filter((t) => komtOvereen(t, tekst) && boek.kanIndelen(t)).sort(nieuwsteEerst);
}

/**
 * Welke bestaande transacties de regel meteen een categorie geeft:
 * `zonder-categorie` alleen wat er nog geen heeft, `alles` ook wat er al een
 * andere heeft. Wat je zelf al indeelde blijft dus staan tenzij je het vraagt.
 */
export function selectieVoorRegel(boek: Boek, tekst: string, categorieId: string, toepassen: Toepassen): Transaction[] {
  if (toepassen === 'geen') return [];
  return raakvlakken(boek, tekst).filter((t) =>
    toepassen === 'alles' ? t.category !== categorieId : !boek.categorie(t.category),
  );
}

export function regelVoorbeeld(
  boek: Boek,
  tekst: string,
  categorieId: string,
  categorieNaam: string,
  bestaande: readonly RegelInfo[],
  alle: readonly RuweRegel[] = [],
): RegelVoorbeeld {
  const raak = raakvlakken(boek, tekst);
  const allemaal = boek.tx.filter((t) => komtOvereen(t, tekst)).length;
  let zonder = 0;
  let anders = 0;
  let gelijk = 0;
  for (const t of raak) {
    if (!boek.categorie(t.category)) zonder++;
    else if (t.category === categorieId) gelijk++;
    else anders++;
  }
  const dubbel = bestaande.find((r) => r.tekst.toLowerCase() === tekst.toLowerCase());
  return {
    tekst,
    categorieId,
    categorie: categorieNaam,
    totaal: raak.length,
    zonderCategorie: zonder,
    anders,
    gelijk,
    overgeslagen: allemaal - raak.length,
    voorbeelden: raak.slice(0, VOORBEELDEN).map((t) => maakRij(boek, t)),
    bestaandeRegel: dubbel ? { id: dubbel.id, categorie: dubbel.categorie } : null,
    overlap: overlap(boek, alle, raak, dubbel?.id ?? null),
  };
}
