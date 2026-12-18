/**
 * Het wijzigingslog: van elke wijziging die de app in je administratie maakt
 * staat er wat het was en wat het werd, zodat je hem kunt terugdraaien. Dat is
 * fijner dan een herstelpunt, want dat zet de hele administratie terug.
 *
 * Eén regel JSON per gebeurtenis in een bestand naast de rest van de app-
 * gegevens, alleen achteraan aangevuld. Zo kan er bij een storing hooguit de
 * laatste regel half zijn (dan blokkeren nieuwe writes tot herstel), en is het log met het blote oog
 * te lezen en in de back-up mee te nemen.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { type RuweRegel, RuweRegelSchema } from './domein/regelmodel';
import { type Account, AccountSchema, type Transaction, TransactionSchema } from './domein/types';
import { HttpFout } from './fout';

export interface RekeningWijziging {
  soort: 'toevoegen' | 'naam' | 'stand' | 'sluiten';
  voor: Account | null;
  na: Account;
  boeking?: Transaction;
}

/** Het budget in Actual omzetten: type en bedragen, met wat het was en wat het werd. */
export interface BudgetWijziging {
  soortVoor: 'envelope' | 'tracking';
  soortNa: 'envelope' | 'tracking';
  bedragen: Array<{ maand: string; categorie: string; voor: number; na: number }>;
}

/**
 * Eén transactie in een wijziging: wat het veld was en wat het werd. Zonder
 * `veld` gaat het om de categorie (zo blijven oudere regels in het log geldig).
 */
export interface WijzigingRegel {
  transactie: string;
  veld?: 'notitie';
  /** Om de wijziging later te herkennen; de bron van waarheid blijft Actual. */
  naam: string;
  datum: string;
  bedrag: number;
  voor: string | null;
  na: string | null;
}

const VeldenSchema = z.object({
  id: z.string(),
  imported_id: z.string().nullish(),
  imported_payee: z.string().nullish(),
  notes: z.string().nullish(),
  category: z.string().nullish(),
  payee: z.string().nullish(),
  cleared: z.boolean().optional(),
});
const KaartImportSchema = z.object({
  rekeningId: z.string(),
  /** Kenmerken van de nieuwe boekingen. */
  nieuw: z.array(z.string()),
  gekoppeld: z.array(z.object({ id: z.string(), importedId: z.string(), voor: VeldenSchema })),
  /** Na controle: hoe de nieuwe en gekoppelde boekingen in Actual staan. Terugdraaien raakt alleen wat nog zo is. */
  na: z
    .object({
      nieuw: z.array(
        z.object({
          id: z.string(),
          importedId: z.string(),
          date: z.string(),
          amount: z.number().int(),
          category: z.string().nullish(),
          notes: z.string().nullish(),
        }),
      ),
      gekoppeld: z.array(VeldenSchema),
    })
    .optional(),
});
export type KaartImport = z.infer<typeof KaartImportSchema>;

/** Een terugkerende post in Actual gemaakt; terugdraaien verwijdert hem als hij nog zo is. */
export interface SchemaWijziging {
  id: string;
  /** De reeks waarbij de post hoort. */
  sleutel: string;
  naam: string;
  rekeningId: string;
  betalerId: string;
  amountOp: 'isapprox' | 'isbetween';
  amount: number | { num1: number; num2: number };
}

export interface GroepInvoer {
  omschrijving: string;
  wijzigingen: WijzigingRegel[];
  /** De regel die bij deze wijziging is aangemaakt; terugdraaien haalt hem weer weg. */
  regel: { id: string; tekst: string; categorie: string } | null;
  /** Optioneel zodat eerdere JSONL-regels geldig blijven. */
  rekening?: RekeningWijziging;
  budget?: BudgetWijziging;
  schema?: SchemaWijziging;
  /** De categorie-omzetting: alleen terug te draaien met een herstelpunt. */
  categorieOmzetting?: { stappen: number; samengevoegd: number };
  /** Een creditcard-export geïmporteerd: wat erbij kwam en wat gekoppeld werd (met de oude velden). */
  kaartImport?: KaartImport;
  /** Een bestaande regel aangepast (voor en na) of verwijderd (na is `null`). */
  regelWijziging?: { voor: RuweRegel; na: RuweRegel | null };
  /** Een categorie toegevoegd (en zo nodig haar groep); terugdraaien haalt haar weg zolang ze leeg is. */
  categorie?: CategorieToevoeging;
  /**
   * Categorie `van` samengevoegd met `naar`: de transacties staan in `wijzigingen`, de omgezette
   * regels hier, en `van` is verborgen. Terugdraaien zet alles terug wat nog zo is.
   */
  samenvoeging?: { van: string; naar: string; regels: { voor: RuweRegel; na: RuweRegel }[] };
}

/** Een toegevoegde categorie, op naam: Actual kiest het id zelf. */
export interface CategorieToevoeging {
  naam: string;
  groep: string;
  /** De groep is er tegelijk bij gemaakt; die gaat bij terugdraaien ook weg als ze leeg is. */
  groepNieuw: boolean;
}

/** Wat bij elkaar hoort: een selectie in één keer indelen, of een regel met wat die meteen indeelde. */
export interface Groep extends GroepInvoer {
  id: string;
  tijd: string;
  teruggedraaid: string | null;
}

type Gebeurtenis =
  | ({ t: 'groep' } & Omit<Groep, 'teruggedraaid'>)
  | { t: 'terug'; id: string; tijd: string }
  | { t: 'rekening'; id: string; rekening: RekeningWijziging }
  | { t: 'budget'; id: string; budget: BudgetWijziging }
  | { t: 'kaart'; id: string; na: NonNullable<KaartImport['na']> };

const RekeningWijzigingSchema = z.object({
  soort: z.enum(['toevoegen', 'naam', 'stand', 'sluiten']),
  voor: AccountSchema.nullable(),
  na: AccountSchema,
  boeking: TransactionSchema.optional(),
});
const BudgetWijzigingSchema = z.object({
  soortVoor: z.enum(['envelope', 'tracking']),
  soortNa: z.enum(['envelope', 'tracking']),
  bedragen: z.array(
    z.object({ maand: z.string(), categorie: z.string(), voor: z.number().int(), na: z.number().int() }),
  ),
});
const SchemaWijzigingSchema = z.object({
  id: z.string(),
  sleutel: z.string(),
  naam: z.string(),
  rekeningId: z.string(),
  betalerId: z.string(),
  amountOp: z.enum(['isapprox', 'isbetween']),
  amount: z.union([z.number().int(), z.object({ num1: z.number().int(), num2: z.number().int() })]),
});
const GebeurtenisSchema = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('groep'),
    id: z.string(),
    tijd: z.iso.datetime(),
    omschrijving: z.string(),
    wijzigingen: z.array(
      z.object({
        transactie: z.string(),
        veld: z.literal('notitie').optional(),
        naam: z.string(),
        datum: z.string(),
        bedrag: z.number().int(),
        voor: z.string().nullable(),
        na: z.string().nullable(),
      }),
    ),
    regel: z.object({ id: z.string(), tekst: z.string(), categorie: z.string() }).nullable(),
    rekening: RekeningWijzigingSchema.optional(),
    budget: BudgetWijzigingSchema.optional(),
    schema: SchemaWijzigingSchema.optional(),
    regelWijziging: z.object({ voor: RuweRegelSchema, na: RuweRegelSchema.nullable() }).optional(),
    kaartImport: KaartImportSchema.optional(),
    categorieOmzetting: z.object({ stappen: z.number().int(), samengevoegd: z.number().int() }).optional(),
    categorie: z.object({ naam: z.string(), groep: z.string(), groepNieuw: z.boolean() }).optional(),
    samenvoeging: z
      .object({
        van: z.string(),
        naar: z.string(),
        regels: z.array(z.object({ voor: RuweRegelSchema, na: RuweRegelSchema })),
      })
      .optional(),
  }),
  z.object({ t: z.literal('terug'), id: z.string(), tijd: z.iso.datetime() }),
  z.object({ t: z.literal('rekening'), id: z.string(), rekening: RekeningWijzigingSchema }),
  z.object({ t: z.literal('budget'), id: z.string(), budget: BudgetWijzigingSchema }),
  z.object({ t: z.literal('kaart'), id: z.string(), na: KaartImportSchema.shape.na.unwrap() }),
]);

export class Wijzigingslog {
  private readonly groepen = new Map<string, Groep>();
  /** Regels in het bestand die niet te lezen waren; ze komen als melding terug. */
  readonly problemen: string[] = [];

  /** @param pad het bestand, of `null` voor een log dat alleen in het geheugen leeft (tests en demo) */
  constructor(
    private readonly pad: string | null,
    private readonly nu: () => Date = () => new Date(),
  ) {
    if (pad) {
      fs.mkdirSync(path.dirname(pad), { recursive: true });
      if (fs.existsSync(pad)) this.lees(pad);
    }
  }

  private lees(pad: string): void {
    const regels = fs.readFileSync(pad, 'utf8').split(/\r?\n/);
    regels.forEach((regel, i) => {
      if (!regel.trim()) return;
      try {
        const g = GebeurtenisSchema.parse(JSON.parse(regel));
        if (g.t === 'groep') {
          const { t: _t, ...rest } = g;
          this.groepen.set(g.id, { ...rest, teruggedraaid: null });
        } else if (g.t === 'terug') {
          const groep = this.groepen.get(g.id);
          if (groep) groep.teruggedraaid = g.tijd;
        } else if (g.t === 'rekening') {
          const groep = this.groepen.get(g.id);
          if (groep) groep.rekening = g.rekening;
        } else if (g.t === 'budget') {
          const groep = this.groepen.get(g.id);
          if (groep) groep.budget = g.budget;
        } else if (g.t === 'kaart') {
          const groep = this.groepen.get(g.id);
          if (groep?.kaartImport) groep.kaartImport.na = g.na;
        }
      } catch {
        this.problemen.push(`regel ${i + 1} van het wijzigingslog is onleesbaar`);
      }
    });
  }

  private schrijf(gebeurtenis: Gebeurtenis): void {
    this.controleerSchrijfbaar();
    if (this.pad) {
      let fd: number | undefined;
      try {
        fd = fs.openSync(this.pad, 'a');
        fs.writeFileSync(fd, `${JSON.stringify(gebeurtenis)}\n`, 'utf8');
        fs.fsyncSync(fd);
      } catch {
        this.problemen.push('Schrijven van het wijzigingslog is mislukt; controle en herstel nodig');
        throw new HttpFout(
          503,
          'Het wijzigingslog kon niet duurzaam worden bewaard. Controleer deze poging voordat je opnieuw schrijft.',
        );
      } finally {
        if (fd !== undefined) fs.closeSync(fd);
      }
    }
  }

  controleerSchrijfbaar(): void {
    if (this.problemen.length > 0)
      throw new HttpFout(503, 'Het wijzigingslog is onleesbaar. Herstel het log vóór nieuwe wijzigingen.');
    if (this.pad) {
      try {
        const fd = fs.openSync(this.pad, 'a');
        try {
          if (!fs.fstatSync(fd).isFile()) throw new Error('Geen logbestand');
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        this.problemen.push('Het wijzigingslog kan niet worden geopend');
        throw new HttpFout(
          503,
          'Het wijzigingslog kan niet worden geschreven. Controleer deze poging voordat je opnieuw schrijft.',
        );
      }
    }
  }

  noteer(invoer: GroepInvoer): Groep {
    const groep: Groep = {
      ...invoer,
      id: `w-${randomUUID().slice(0, 8)}`,
      tijd: this.nu().toISOString(),
      teruggedraaid: null,
    };
    const { teruggedraaid: _t, ...opslaan } = groep;
    this.schrijf({ t: 'groep', ...opslaan });
    this.groepen.set(groep.id, groep);
    return groep;
  }

  /** Legt het Actual-id, en na controle de precieze gelezen boeking, in hetzelfde append-only log vast. */
  bevestigRekening(id: string, rekening: RekeningWijziging): void {
    const groep = this.groepen.get(id);
    if (!groep) throw new Error('Wijzigingsgroep niet gevonden');
    this.schrijf({ t: 'rekening', id, rekening });
    groep.rekening = rekening;
  }

  /** Legt de precieze bedragen (voor en na) van een budgetwijziging vast, vóór ze naar Actual gaan. */
  bevestigBudget(id: string, budget: BudgetWijziging): void {
    const groep = this.groepen.get(id);
    if (!groep) throw new Error('Wijzigingsgroep niet gevonden');
    this.schrijf({ t: 'budget', id, budget });
    groep.budget = budget;
  }

  /** Legt na controle vast hoe de geïmporteerde boekingen in Actual staan. */
  bevestigKaart(id: string, na: NonNullable<KaartImport['na']>): void {
    const groep = this.groepen.get(id);
    if (!groep?.kaartImport) throw new Error('Wijzigingsgroep niet gevonden');
    this.schrijf({ t: 'kaart', id, na });
    groep.kaartImport.na = na;
  }

  /** Legt vast dat een wijziging is teruggedraaid, zodat het niet twee keer kan. */
  zetTeruggedraaid(id: string): void {
    const groep = this.groepen.get(id);
    if (!groep) return;
    const tijd = this.nu().toISOString();
    this.schrijf({ t: 'terug', id, tijd });
    groep.teruggedraaid = tijd;
  }

  groep(id: string): Groep | undefined {
    return this.groepen.get(id);
  }

  /** De laatste wijzigingen, de nieuwste eerst. */
  recent(limiet: number): Groep[] {
    // Omgekeerd vóór het (stabiele) sorteren: bij hetzelfde tijdstip staat de laatst genoteerde bovenaan.
    return [...this.groepen.values()]
      .reverse()
      .sort((a, b) => b.tijd.localeCompare(a.tijd))
      .slice(0, limiet);
  }
}
