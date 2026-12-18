/**
 * Jouw oordeel over herkende terugkerende reeksen: bevestigd of genegeerd.
 * In de app-map naast het wijzigingslog, niet in Actual; geschreven via een
 * tijdelijk bestand en een hernoeming, en nooit over een onleesbaar bestand.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HttpFout } from './fout';

const OordelenSchema = z.record(z.string(), z.enum(['bevestigd', 'genegeerd']));
type Oordeel = 'bevestigd' | 'genegeerd';

export class TerugkerendOordelen {
  private oordelen: Record<string, Oordeel> = {};
  readonly probleem: string | null = null;

  /** @param pad het bestand, of `null` om alleen in het geheugen te bewaren (tests en demo) */
  constructor(private readonly pad: string | null) {
    if (!pad || !fs.existsSync(pad)) return;
    try {
      this.oordelen = OordelenSchema.parse(JSON.parse(fs.readFileSync(pad, 'utf8')));
    } catch (fout) {
      this.probleem = `De oordelen over terugkerende betalingen zijn niet te lezen: ${fout instanceof Error ? fout.message : String(fout)}`;
    }
  }

  alle(): ReadonlyMap<string, Oordeel> {
    return new Map(Object.entries(this.oordelen));
  }

  /** `null` haalt je oordeel weg. */
  zet(sleutel: string, oordeel: Oordeel | null): void {
    if (this.probleem) throw new HttpFout(503, this.probleem);
    const nieuw = { ...this.oordelen };
    if (oordeel === null) delete nieuw[sleutel];
    else nieuw[sleutel] = oordeel;
    if (this.pad) {
      fs.mkdirSync(path.dirname(this.pad), { recursive: true });
      const tijdelijk = `${this.pad}.${process.pid}.tmp`;
      fs.writeFileSync(tijdelijk, `${JSON.stringify(nieuw, null, 1)}\n`, 'utf8');
      fs.renameSync(tijdelijk, this.pad);
    }
    this.oordelen = nieuw;
  }
}
