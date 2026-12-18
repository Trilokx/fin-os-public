import type { Stap } from '../domein/categorieomzetting';
import type { RuweRegel } from '../domein/regelmodel';
import type { RegelInfo } from '../domein/regels';
import type { SchemaPlan } from '../domein/schemas';
import type { Snapshot, Transaction } from '../domein/types';

/** De nieuwe categorie van één transactie; `null` haalt de categorie weg. */
export interface CategorieWijziging {
  id: string;
  categorie: string | null;
}

/** De nieuwe notitie van één transactie; `null` maakt haar leeg. */
export interface NotitieWijziging {
  id: string;
  notitie: string | null;
}

/** Een boeking zoals een import haar aanlevert. */
export interface ImportBoeking {
  date: string;
  amount: number;
  imported_payee: string;
  notes: string;
  imported_id: string;
}

/** Wat Actual's import doet of zou doen. */
export interface ImportUitkomst {
  /** Nieuwe boekingen; bij een proef zijn de ids voorlopig. */
  toegevoegd: string[];
  /** Bestaande boekingen waaraan een regel gekoppeld wordt (en die dus veranderen). */
  gekoppeld: Array<{ id: string; importedId: string }>;
  /** Regels die er al precies zo staan. */
  aanwezig: number;
  fouten: string[];
}

/** Velden van een boeking terugzetten (bij terugdraaien). */
export type BoekingVelden = { id: string } & Partial<
  Pick<Transaction, 'imported_id' | 'imported_payee' | 'notes' | 'category' | 'payee' | 'cleared'>
>;

/** Eén begroot bedrag in één maand. */
export interface BudgetBedrag {
  maand: string;
  categorie: string;
  bedrag: number;
}

/**
 * De bron van de gegevens. In productie is dat Actual (via zijn API); in
 * tests en in de demo-stand zijn het synthetische gegevens.
 */
export interface ActualBron {
  /** Verbinding met Actual opbouwen; mag opnieuw worden aangeroepen na een storing. */
  verbind(): Promise<void>;
  /** Synchroniseren met de Actual-server en alles lezen. */
  laad(): Promise<Snapshot>;
  /** Categorie van één transactie zetten; wacht tot Actual het verwerkt heeft. */
  zetCategorie(id: string, categorie: string | null): Promise<void>;
  /** De categorie van meerdere transacties in één keer zetten; wacht tot Actual alles verwerkt heeft. */
  zetCategorieen(wijzigingen: readonly CategorieWijziging[]): Promise<void>;
  /** De notitie van meerdere transacties in één keer zetten; wacht tot Actual alles verwerkt heeft. */
  zetNotities(wijzigingen: readonly NotitieWijziging[]): Promise<void>;
  /** De eenvoudige regels ("bevat deze tekst, dan deze categorie") die Actual nu heeft. */
  regels(): Promise<RegelInfo[]>;
  /** Een regel aanmaken: staat de omschrijving van de bank op `tekst`, dan krijgt de transactie deze categorie. */
  maakRegel(tekst: string, categorieId: string, id?: string): Promise<string>;
  verwijderRegel(id: string): Promise<void>;
  /** Alle regels, in elke vorm. */
  alleRegels(): Promise<RuweRegel[]>;
  /** Een bestaande regel overschrijven met deze voorwaarden en acties. */
  zetRegel(regel: RuweRegel): Promise<void>;
  /**
   * Een verwijderde regel opnieuw maken met dezelfde inhoud. Actual markeert een
   * verwijderde regel alleen als verwijderd, dus het id is nieuw. Geeft het nieuwe id terug.
   */
  herstelRegel(regel: RuweRegel): Promise<string>;
  maakRekening(naam: string, buitenBudget: boolean): Promise<string>;
  /** Een uitgavencategorie maken in een bestaande groep, of in een nieuwe groep met deze naam. */
  maakCategorie(
    naam: string,
    groep: { id: string } | { nieuw: string },
  ): Promise<{ categorieId: string; groepId: string }>;
  /** Een categorie verbergen (of weer tonen); transacties en bedragen blijven. */
  verbergCategorie(categorieId: string, verborgen: boolean): Promise<void>;
  /** Een lege categorie verwijderen, en daarna de groep als die is meegegeven. */
  verwijderCategorie(categorieId: string, groepId: string | null): Promise<void>;
  wijzigRekening(id: string, velden: { name?: string; closed?: boolean }): Promise<void>;
  verwijderRekening(id: string): Promise<void>;
  voegBoeking(boeking: Transaction): Promise<void>;
  /** Het budgettype van Actual zetten (envelop of tracking); de bedragen van elk type blijven apart bewaard. */
  zetBudgetSoort(soort: 'envelope' | 'tracking'): Promise<void>;
  /** Begrote bedragen zetten in het budgettype dat nu geldt, in één batch. */
  zetBudgetBedragen(bedragen: readonly BudgetBedrag[]): Promise<void>;
  verwijderBoeking(id: string): Promise<void>;
  /**
   * Boekingen importeren zoals Actual dat doet: ontdubbelen op kenmerk,
   * koppelen aan een bestaande boeking (zelfde bedrag, binnen 7 dagen) en de
   * regels toepassen. Met `proef` verandert er niets.
   */
  importeer(rekeningId: string, boekingen: readonly ImportBoeking[], proef: boolean): Promise<ImportUitkomst>;
  /**
   * De stappen van de categorie-omzetting uitvoeren, in volgorde, en één keer
   * synchroniseren. Geeft per nieuwe groep (sleutel `nieuw:<naam>`) het id terug.
   */
  zetCategorieenOm(stappen: readonly Stap[]): Promise<Record<string, string>>;
  /** Velden van boekingen zetten, in één batch, zonder overboekingslogica. */
  zetVelden(velden: readonly BoekingVelden[]): Promise<void>;
  /** Een terugkerende post maken met het afgesproken id; boekt zelf niets. Geeft het id terug. */
  maakSchema(plan: SchemaPlan): Promise<string>;
  /** Een terugkerende post (en zijn regel) verwijderen. */
  verwijderSchema(id: string): Promise<void>;
}
