/**
 * Nakijken: transacties die nog een oordeel nodig hebben ("Te beoordelen" of
 * zonder categorie), met een voorstel uit je eigen geschiedenis.
 *
 * Het voorstel is bewust eenvoudig: dezelfde tegenpartij, in dezelfde
 * richting, kreeg eerder deze categorie. Op het afgelopen jaar klopte dat in
 * 97% van de gevallen waar zo'n eerdere transactie bestond. Wat geen
 * geschiedenis heeft, krijgt geen voorstel: dat kies je zelf.
 */
import type { LokaalVoorstel } from '@finos/shared';
import type { Boek } from './boek';
import type { Transaction } from './types';
import { zoekSleutel } from './winkel';

/** De categorie waarin twijfelgevallen staan; telt als gewone uitgave tot je hem indeelt. */
export const TE_BEOORDELEN = 'Te beoordelen';

export function moetNakijken(boek: Boek, t: Transaction): boolean {
  // "Telt niet mee" heeft geen categorie nodig: het is geen inkomen of uitgave.
  if (!boek.kanIndelen(t) || boek.nietMeetellen(t)) return false;
  const c = boek.categorie(t.category);
  return !c || c.name === TE_BEOORDELEN;
}

/** De tegenpartij als zoeksleutel: bij PayPal de winkel, anders wat de bank doorgaf. */
export function tegenpartijSleutel(boek: Boek, t: Transaction): string {
  const bron = boek.payPalWinkel(t) ?? t.imported_payee ?? boek.betaler(t.payee)?.name ?? '';
  return zoekSleutel(bron).toLowerCase();
}

export interface Geschiedenis {
  /** Wat dezelfde tegenpartij eerder kreeg; `null` als ze nooit eerder ingedeeld voorkwam. */
  voorstel(t: Transaction): LokaalVoorstel | null;
}

export function bouwGeschiedenis(boek: Boek): Geschiedenis {
  const tellingen = new Map<string, Map<string, number>>();
  for (const t of boek.tx) {
    if (!boek.kanIndelen(t) || moetNakijken(boek, t)) continue;
    const c = boek.categorie(t.category);
    if (!c) continue;
    const sleutel = tegenpartijSleutel(boek, t);
    if (sleutel.length < 2) continue;
    const k = `${t.amount < 0 ? '-' : '+'}${sleutel}`;
    const telling = tellingen.get(k) ?? new Map<string, number>();
    telling.set(c.id, (telling.get(c.id) ?? 0) + 1);
    tellingen.set(k, telling);
  }

  return {
    voorstel(t) {
      const sleutel = tegenpartijSleutel(boek, t);
      const telling = tellingen.get(`${t.amount < 0 ? '-' : '+'}${sleutel}`);
      if (!telling) return null;
      let beste: [string, number] | null = null;
      let van = 0;
      for (const [id, keer] of telling) {
        van += keer;
        if (!beste || keer > beste[1]) beste = [id, keer];
      }
      const c = beste ? boek.categorie(beste[0]) : undefined;
      return beste && c ? { categorieId: c.id, categorie: c.name, keer: beste[1], van } : null;
    },
  };
}

/** Alles wat nagekeken moet worden, nieuwste eerst; bij `sinds` alleen vanaf die datum. */
export function teBeoordelen(boek: Boek, sinds: string | null): Transaction[] {
  return boek.tx
    .filter((t) => (sinds === null || t.date >= sinds) && moetNakijken(boek, t))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.sort_order ?? 0) - (a.sort_order ?? 0));
}
