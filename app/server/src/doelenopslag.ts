/**
 * Je doelen, in de app-map (niet in Actual). Tot je iets wijzigt komen ze uit
 * `config/doelen.csv`; bij de eerste wijziging worden ze hier bewaard en is dit
 * de enige bron. Geschreven via een tijdelijk bestand en een hernoeming, en
 * nooit over een onleesbaar bestand.
 */
import fs from 'node:fs';
import path from 'node:path';
import { type DoelInvoer, DoelInvoerSchema } from '@finos/shared';
import { z } from 'zod';
import { HttpFout } from './fout';

const BestandSchema = z.object({ doelen: z.array(DoelInvoerSchema.required({ id: true })) });
type Opgeslagen = DoelInvoer & { id: string };

export class DoelenOpslag {
  private doelen: Opgeslagen[] | null = null;
  readonly probleem: string | null = null;

  /** @param pad het bestand, of `null` om alleen in het geheugen te bewaren (tests en demo) */
  constructor(private readonly pad: string | null) {
    if (!pad || !fs.existsSync(pad)) return;
    try {
      this.doelen = BestandSchema.parse(JSON.parse(fs.readFileSync(pad, 'utf8'))).doelen;
    } catch (fout) {
      this.probleem = `De doelen zijn niet te lezen: ${fout instanceof Error ? fout.message : String(fout)}`;
    }
  }

  /** De bewaarde doelen, of `null` als er nog niets bewaard is (dan gelden die uit de config). */
  alle(): readonly Opgeslagen[] | null {
    return this.doelen;
  }

  /** Bewaart de hele lijst. */
  bewaar(doelen: readonly Opgeslagen[]): void {
    if (this.probleem) throw new HttpFout(503, this.probleem);
    if (this.pad) {
      fs.mkdirSync(path.dirname(this.pad), { recursive: true });
      const tijdelijk = `${this.pad}.${process.pid}.tmp`;
      fs.writeFileSync(tijdelijk, `${JSON.stringify({ doelen }, null, 1)}\n`, 'utf8');
      fs.renameSync(tijdelijk, this.pad);
    }
    this.doelen = [...doelen];
  }
}
