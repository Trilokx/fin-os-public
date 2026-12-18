/**
 * Opgeslagen weergaven van Rapporten: een naam en de vraag (soort, periode,
 * filters). Ze staan in de app-map naast het wijzigingslog, niet in Actual:
 * het zijn voorkeuren, geen administratie.
 *
 * Het bestand wordt in zijn geheel geschreven via een tijdelijk bestand en een
 * hernoeming, zodat een onderbreking nooit een half bestand achterlaat.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  type RapportWeergave,
  type RapportWeergaveInvoer,
  RapportWeergaveInvoerSchema,
  RapportWeergavenSchema,
} from '@finos/shared';
import { HttpFout } from './fout';

const MAX_WEERGAVEN = 50;

export class RapportWeergaven {
  private lijst: RapportWeergave[] = [];
  /** Waarom het bestand niet te lezen was; dan wordt er ook niet overheen geschreven. */
  readonly probleem: string | null = null;

  /** @param pad het bestand, of `null` om alleen in het geheugen te bewaren (tests en demo) */
  constructor(
    private readonly pad: string | null,
    private readonly nu: () => Date = () => new Date(),
  ) {
    if (!pad || !fs.existsSync(pad)) return;
    try {
      this.lijst = RapportWeergavenSchema.parse(JSON.parse(fs.readFileSync(pad, 'utf8'))).weergaven;
    } catch (fout) {
      this.probleem = `Opgeslagen weergaven niet te lezen: ${fout instanceof Error ? fout.message : String(fout)}`;
    }
  }

  alle(): RapportWeergave[] {
    return [...this.lijst].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }

  bewaar(invoer: RapportWeergaveInvoer): RapportWeergave {
    this.magSchrijven();
    const { naam, vraag } = RapportWeergaveInvoerSchema.parse(invoer);
    const bestaand = this.lijst.find((w) => w.naam.toLocaleLowerCase('nl') === naam.toLocaleLowerCase('nl'));
    if (!bestaand && this.lijst.length >= MAX_WEERGAVEN) {
      throw new HttpFout(409, `Je hebt al ${MAX_WEERGAVEN} weergaven; verwijder er eerst een.`);
    }
    // Dezelfde naam opnieuw bewaren werkt die weergave bij.
    const weergave: RapportWeergave = {
      id: bestaand?.id ?? `r-${randomUUID().slice(0, 8)}`,
      naam,
      vraag,
      gemaakt: this.nu().toISOString(),
    };
    this.schrijf([...this.lijst.filter((w) => w.id !== weergave.id), weergave]);
    return weergave;
  }

  verwijder(id: string): void {
    this.magSchrijven();
    if (!this.lijst.some((w) => w.id === id)) throw new HttpFout(404, 'Weergave niet gevonden');
    this.schrijf(this.lijst.filter((w) => w.id !== id));
  }

  private magSchrijven(): void {
    if (this.probleem) throw new HttpFout(503, this.probleem);
  }

  private schrijf(nieuw: RapportWeergave[]): void {
    if (this.pad) {
      fs.mkdirSync(path.dirname(this.pad), { recursive: true });
      const tijdelijk = `${this.pad}.${process.pid}.tmp`;
      fs.writeFileSync(tijdelijk, `${JSON.stringify({ weergaven: nieuw }, null, 1)}\n`, 'utf8');
      fs.renameSync(tijdelijk, this.pad);
    }
    this.lijst = nieuw;
  }
}
