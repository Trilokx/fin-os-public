/**
 * Het concept voor het nieuwe budget: jouw eigen laag en maandbedrag per
 * categorie, bovenop het voorstel. Het staat in de app-map naast het
 * wijzigingslog, niet in Actual: pas na een akkoord gaat het plan naar Actual.
 *
 * Het bestand wordt in zijn geheel geschreven via een tijdelijk bestand en een
 * hernoeming; een onleesbaar bestand wordt nooit overschreven.
 */
import fs from 'node:fs';
import path from 'node:path';
import { type BudgetLaag, BudgetLaagSchema, CentenSchema } from '@finos/shared';
import { z } from 'zod';
import { HttpFout } from './fout';

const ConceptSchema = z.object({
  lagen: z.record(z.string(), BudgetLaagSchema),
  bedragen: z.record(z.string(), CentenSchema.min(0)),
});
export type Concept = z.infer<typeof ConceptSchema>;

export class BudgetConcept {
  private concept: Concept = { lagen: {}, bedragen: {} };
  readonly probleem: string | null = null;

  /** @param pad het bestand, of `null` om alleen in het geheugen te bewaren (tests en demo) */
  constructor(private readonly pad: string | null) {
    if (!pad || !fs.existsSync(pad)) return;
    try {
      this.concept = ConceptSchema.parse(JSON.parse(fs.readFileSync(pad, 'utf8')));
    } catch (fout) {
      this.probleem = `Het budgetconcept is niet te lezen: ${fout instanceof Error ? fout.message : String(fout)}`;
    }
  }

  /** Jouw lagen per categorie. */
  lagen(): ReadonlyMap<string, BudgetLaag> {
    return new Map(Object.entries(this.concept.lagen));
  }

  /** Jouw maandbedragen per categorie, in centen. */
  bedragen(): ReadonlyMap<string, number> {
    return new Map(Object.entries(this.concept.bedragen));
  }

  /** Eén categorie aanpassen; `null` haalt jouw keuze weg (dan geldt het voorstel weer). */
  zet(categorie: string, wijziging: { laag?: BudgetLaag | null; bedrag?: number | null }): void {
    if (this.probleem) throw new HttpFout(503, this.probleem);
    const lagen = { ...this.concept.lagen };
    const bedragen = { ...this.concept.bedragen };
    if (wijziging.laag !== undefined) {
      if (wijziging.laag === null) delete lagen[categorie];
      else lagen[categorie] = wijziging.laag;
    }
    if (wijziging.bedrag !== undefined) {
      if (wijziging.bedrag === null) delete bedragen[categorie];
      else bedragen[categorie] = wijziging.bedrag;
    }
    this.schrijf({ lagen, bedragen });
  }

  /** Alles terug naar het voorstel. */
  wis(): void {
    if (this.probleem) throw new HttpFout(503, this.probleem);
    this.schrijf({ lagen: {}, bedragen: {} });
  }

  private schrijf(nieuw: Concept): void {
    if (this.pad) {
      fs.mkdirSync(path.dirname(this.pad), { recursive: true });
      const tijdelijk = `${this.pad}.${process.pid}.tmp`;
      fs.writeFileSync(tijdelijk, `${JSON.stringify(nieuw, null, 1)}\n`, 'utf8');
      fs.renameSync(tijdelijk, this.pad);
    }
    this.concept = nieuw;
  }
}
