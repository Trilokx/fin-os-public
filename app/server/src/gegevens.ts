/**
 * Houdt de laatste stand uit Actual vast en ververst die. Alle bewerkingen
 * (laden en schrijven) lopen na elkaar via een wachtrij, zodat ze nooit door
 * elkaar lopen.
 */
import { createHash } from 'node:crypto';
import type { ActualBron } from './bron';
import type { Snapshot } from './domein/types';

export interface Huidig {
  snapshot: Snapshot;
  /** Korte vingerafdruk van de inhoud: verandert alleen als de gegevens veranderen. */
  versie: string;
  geladen: Date;
}

export interface GegevensOpties {
  /** Milliseconden tussen twee keer verversen; standaard vijf minuten. */
  verversMs?: number;
  nu?: () => Date;
  log?: (bericht: string, fout?: unknown) => void;
  /**
   * Zo lang mag lezen uit Actual duren; daarna geldt het als mislukt en gaat de
   * wachtrij verder (standaard drie minuten). Alleen voor lezen: een schrijfactie
   * halverwege loslaten zou gevaarlijker zijn dan wachten.
   */
  laadLimietMs?: number;
}

const versieVan = (snapshot: Snapshot): string =>
  createHash('sha256').update(JSON.stringify(snapshot)).digest('hex').slice(0, 16);

const bericht = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class Gegevens {
  private wachtrij: Promise<unknown> = Promise.resolve();
  private stand: Huidig | null = null;
  private laatsteFout: string | null = null;
  private verbonden = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly bron: ActualBron,
    private readonly opties: GegevensOpties = {},
  ) {}

  /** De laatste geslaagde stand, of `null` als er nog nooit iets geladen is. */
  get huidig(): Huidig | null {
    return this.stand;
  }

  /** Waarom de laatste poging om te verversen mislukte, of `null`. */
  get fout(): string | null {
    return this.laatsteFout;
  }

  /** Voert taken na elkaar uit; een mislukte taak houdt de wachtrij niet tegen. */
  serieel<T>(taak: () => Promise<T>): Promise<T> {
    const p = this.wachtrij.then(taak, taak);
    this.wachtrij = p.catch(() => undefined);
    return p;
  }

  /** Opnieuw lezen uit Actual. Bij een fout blijft de vorige stand staan; de fout gooien we door. */
  ververs(): Promise<void> {
    return this.serieel(() => this.laad());
  }

  /** Categorie zetten in Actual en daarna opnieuw laden. */
  zetCategorie(id: string, categorie: string | null): Promise<void> {
    return this.serieel(async () => {
      await this.bron.zetCategorie(id, categorie);
      await this.laad();
    });
  }

  /** Eerste keer laden, daarna elke `verversMs` opnieuw. Een storing tijdens starten stopt de server niet. */
  async start(): Promise<void> {
    await this.ververs().catch(() => undefined);
    this.timer = setInterval(
      () => {
        void this.ververs().catch(() => undefined);
      },
      this.opties.verversMs ?? 5 * 60_000,
    );
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /**
   * Opnieuw lezen uit Actual. Alleen binnen `serieel` aanroepen (zoals
   * `ververs` doet): daarbuiten kan het door een schrijfactie heen lopen.
   */
  async laad(): Promise<void> {
    try {
      if (!this.verbonden) {
        await this.bron.verbind();
        this.verbonden = true;
      }
      const limiet = this.opties.laadLimietMs ?? 3 * 60_000;
      let wekker: NodeJS.Timeout | undefined;
      const snapshot = await Promise.race([
        this.bron.laad(),
        new Promise<never>((_, mis) => {
          wekker = setTimeout(() => {
            // De volgende keer opnieuw verbinden: deze verbinding reageert niet meer.
            this.verbonden = false;
            mis(new Error(`Lezen uit Actual duurde langer dan ${Math.round(limiet / 1000)} seconden.`));
          }, limiet);
        }),
      ]).finally(() => clearTimeout(wekker));
      this.stand = { snapshot, versie: versieVan(snapshot), geladen: (this.opties.nu ?? (() => new Date()))() };
      this.laatsteFout = null;
    } catch (e) {
      this.laatsteFout = bericht(e);
      this.opties.log?.('Laden uit Actual mislukt', e);
      throw e;
    }
  }
}
