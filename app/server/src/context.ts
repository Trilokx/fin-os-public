import type { DoelInvoer } from '@finos/shared';
import type { FastifyRequest } from 'fastify';
import type { BudgetConcept } from './budgetconcept';
import type { DoelenOpslag } from './doelenopslag';
import type { Boek } from './domein/boek';
import { HttpFout } from './fout';
import type { Gegevens } from './gegevens';
import type { IndelingOpslag } from './indelingopslag';
import type { Omgeving } from './omgeving';
import type { TerugkerendOordelen } from './oordelen';
import type { Schrijver } from './schrijven';
import type { RapportWeergaven } from './weergaven';

/** Wat de routes nodig hebben; in tests vervangbaar door testdubbels. */
export interface Context {
  gegevens: Gegevens;
  /** Alles wat de app in je administratie wijzigt, met controle en wijzigingslog. */
  schrijver: Schrijver;
  /** Jouw oordeel over herkende terugkerende reeksen (in de app-map). */
  oordelen: TerugkerendOordelen;
  /** Het concept voor het nieuwe budget (in de app-map, niet in Actual). */
  budgetConcept: BudgetConcept;
  /** De rekeningindeling (in de app-map, niet in Actual). */
  indeling: IndelingOpslag;
  /** Je doelen (in de app-map, niet in Actual). */
  doelen: DoelenOpslag;
  /** De doelen zolang er nog niets bewaard is: uit `config/doelen.csv`, of de demo. */
  doelenStart: (boek: Boek) => DoelInvoer[];
  /** Opgeslagen weergaven van Rapporten (in de app-map, niet in Actual). */
  weergaven: RapportWeergaven;
  /** Leest de omgeving (config en controlestatus) op dit moment. */
  omgeving: (nu: Date) => Omgeving;
  nu: () => Date;
  /**
   * De oorsprong(en) waarvandaan schrijfroutes mogen worden aangeroepen, met komma's gescheiden:
   * `https://localhost:5010,https://finos.tailnet.ts.net`.
   */
  toegestaneOrigin: string;
  configDir: string;
  auditDir: string;
}

/**
 * Schrijfroutes alleen vanuit de app zelf: een andere website kan zo geen
 * wijziging sturen, ook niet via de browser van de gebruiker. Daarnaast alleen
 * JSON: een formulier van een andere site kan dat type niet versturen.
 *
 * Wordt voor elke aanvraag die niet alleen leest gecontroleerd (zie app.ts),
 * dus een nieuwe schrijfroute kan dit niet vergeten.
 */
export function beveiligSchrijfroute(req: FastifyRequest, ctx: Context): void {
  const toegestaan = ctx.toegestaneOrigin.split(',').map((o) => o.trim());
  if (!req.headers.origin || !toegestaan.includes(req.headers.origin)) throw new HttpFout(403, 'Niet toegestaan');
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new HttpFout(415, 'Verwacht JSON');
  }
}
