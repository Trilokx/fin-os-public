/**
 * De rekeningindeling, in de app-map (niet in Actual): welke rekeningen
 * betaalrekening, spaarpot, creditcard of verborgen zijn, en in welke
 * volgorde. Bewaard op rekening-id, zodat een andere naam niets verschuift.
 * Zolang er niets bewaard is, geldt de standaardindeling uit de code.
 *
 * `tools/overzicht_controle.py` leest hetzelfde bestand, zodat de
 * onafhankelijke controle met dezelfde indeling rekent.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { type Indeling, STANDAARD_INDELING } from './domein/indeling';
import type { Snapshot } from './domein/types';
import { HttpFout } from './fout';

export const IndelingBestandSchema = z.object({
  betalen: z.array(z.string()),
  potten: z.array(z.string()),
  kaart: z.string().nullable(),
  verborgen: z.array(z.string()),
});
export type IndelingBestand = z.infer<typeof IndelingBestandSchema>;

export class IndelingOpslag {
  private bestand: IndelingBestand | null = null;
  readonly probleem: string | null = null;
  /** Telt op bij elke wijziging: wat met de oude indeling is uitgerekend, is daarna niet meer geldig. */
  versie = 0;

  /** @param pad het bestand, of `null` om alleen in het geheugen te bewaren (tests en demo) */
  constructor(private readonly pad: string | null) {
    if (!pad || !fs.existsSync(pad)) return;
    try {
      this.bestand = IndelingBestandSchema.parse(JSON.parse(fs.readFileSync(pad, 'utf8')));
    } catch (fout) {
      this.probleem = `De rekeningindeling is niet te lezen: ${fout instanceof Error ? fout.message : String(fout)}. De standaardindeling geldt.`;
    }
  }

  get bron(): 'standaard' | 'app' {
    return this.bestand ? 'app' : 'standaard';
  }

  /** De indeling op naam voor deze stand; rekeningen die er niet (meer) zijn vallen weg. */
  voor(snapshot: Snapshot | undefined): Indeling {
    if (!this.bestand || !snapshot) return STANDAARD_INDELING;
    const naam = new Map(snapshot.accounts.map((a) => [a.id, a.name]));
    const namen = (ids: readonly string[]) => ids.flatMap((id) => naam.get(id) ?? []);
    return {
      betalen: namen(this.bestand.betalen),
      potten: namen(this.bestand.potten),
      kaart: (this.bestand.kaart && naam.get(this.bestand.kaart)) || '',
      verborgen: new Set(namen(this.bestand.verborgen)),
      vermogensGroepen: STANDAARD_INDELING.vermogensGroepen,
      aflossingen: STANDAARD_INDELING.aflossingen,
    };
  }

  /** De indeling op id; zonder bestand de standaard, vertaald naar de rekeningen van deze stand. */
  opId(snapshot: Snapshot): IndelingBestand {
    if (this.bestand) return structuredClone(this.bestand);
    const id = new Map(snapshot.accounts.map((a) => [a.name, a.id]));
    const ids = (namen: readonly string[]) => namen.flatMap((n) => id.get(n) ?? []);
    return {
      betalen: ids(STANDAARD_INDELING.betalen),
      potten: ids(STANDAARD_INDELING.potten),
      kaart: id.get(STANDAARD_INDELING.kaart) ?? null,
      verborgen: ids([...STANDAARD_INDELING.verborgen]),
    };
  }

  bewaar(bestand: IndelingBestand): void {
    if (this.probleem && this.pad && fs.existsSync(this.pad)) throw new HttpFout(503, this.probleem);
    if (this.pad) {
      fs.mkdirSync(path.dirname(this.pad), { recursive: true });
      const tijdelijk = `${this.pad}.${process.pid}.tmp`;
      fs.writeFileSync(tijdelijk, `${JSON.stringify(bestand, null, 1)}\n`, 'utf8');
      fs.renameSync(tijdelijk, this.pad);
    }
    this.bestand = structuredClone(bestand);
    this.versie++;
  }
}
