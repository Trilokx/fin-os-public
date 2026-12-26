/**
 * Alles wat de app in je administratie wijzigt, op één plek. Elke wijziging
 * volgt dezelfde weg:
 *
 *   1. kijken of het mag en wat er verandert (`domein/indelen.ts`, `domein/regels.ts`),
 *   2. eerst duurzaam vastleggen in het wijzigingslog, zodat ook een mislukte poging terug te vinden is,
 *   3. schrijven in Actual, in één batch, en afwachten,
 *   4. opnieuw lezen uit Actual en controleren dat het er echt staat.
 *
 * Alles loopt binnen de wachtrij van `Gegevens`: twee wijzigingen (of een
 * wijziging en een verversing) kunnen nooit door elkaar heen lopen, en wat we
 * controleren is de stand van vlak ná onze eigen wijziging.
 */
import { createHash, randomUUID } from 'node:crypto';
import type {
  BudgetLaag,
  BudgetToepassenUitkomst,
  CategorieGebruik,
  CategorieMakenUitkomst,
  CategorieOmzetting,
  CategorieOmzettingUitkomst,
  CategorieSamenvoegenUitkomst,
  CategoriseerUitkomst,
  EenmaligInvoer,
  KaartImportUitkomst,
  KaartVoorbeeld,
  MeetellenInvoer,
  RegelMakenInvoer,
  RegelMakenUitkomst,
  RegelProef,
  RegelProefInvoer,
  Regels,
  RegelVoorbeeld,
  RegelWijzigenInvoer,
  RegelWijzigingUitkomst,
  RekeningMakenInvoer,
  RekeningStandInvoer,
  RekeningWijzigenUitkomst,
  SchemaMakenUitkomst,
  TerugdraaiUitkomst,
  Wijzigingen,
} from '@finos/shared';
import { RekeningMakenInvoerSchema, RekeningNaamInvoerSchema, RekeningStandInvoerSchema } from '@finos/shared';
import type { ActualBron, BoekingVelden } from './bron';
import { Boek } from './domein/boek';
import { budgetVoorstel } from './domein/budget';
import { nieuweGroep, pasToe, planOmzetting } from './domein/categorieomzetting';
import { CATEGORIEVOORSTEL } from './domein/categorievoorstel';
import { amsterdamseDatum, maandVan, plusMaanden } from './domein/datum';
import { metEenmalig, metNietMeetellen, zonderEenmalig, zonderNietMeetellen } from './domein/eenmalig';
import { rond } from './domein/hulp';
import { planCategorisering, type Wijziging } from './domein/indelen';
import type { Indeling } from './domein/indeling';
import { type KaartRegel, leesKaartCsv } from './domein/kaartcsv';
import { proefRegel, regelProef, regelsOverzicht } from './domein/regelbeheer';
import type { RuweRegel } from './domein/regelmodel';
import { beschrijf, bewerkbareVoorwaarde, patroon, regelCategorie, regelKern } from './domein/regelmodel';
import { regelVoorbeeld, selectieVoorRegel } from './domein/regels';
import { vereisNaam, vereisRekening, zelfdeBoeking, zelfdeRekening } from './domein/rekeningbeheer';
import { schemaPlan, vrijeNaam, zelfdeSchema } from './domein/schemas';
import { herkenTerugkerend, type Oordelen } from './domein/terugkerend';
import { maakRij } from './domein/transacties';
import type { Account, Snapshot, Transaction } from './domein/types';
import { HttpFout } from './fout';
import type { Gegevens, Huidig } from './gegevens';
import type {
  BudgetWijziging,
  CategorieToevoeging,
  KaartImport,
  RekeningWijziging,
  SchemaWijziging,
  WijzigingRegel,
  Wijzigingslog,
} from './wijzigingslog';

export interface SchrijverOpties {
  bron: ActualBron;
  gegevens: Gegevens;
  log: Wijzigingslog;
  nu: () => Date;
  /** De rekeningindeling voor een stand; zonder deze optie de standaardindeling. */
  indeling?: (snapshot: Snapshot) => Indeling;
}

/** De velden die een import aan een bestaande boeking verandert, zoals ze nu zijn. */
const velden = (t: Transaction): BoekingVelden => ({
  id: t.id,
  imported_id: t.imported_id ?? null,
  imported_payee: t.imported_payee ?? null,
  notes: t.notes ?? null,
  category: t.category ?? null,
  payee: t.payee ?? null,
  cleared: t.cleared ?? false,
});

const meervoud = (n: number, een: string, meer: string) => (n === 1 ? `1 ${een}` : `${n} ${meer}`);

/** Een stand van minder dan zo lang geleden is vers genoeg om op te schrijven; anders lezen we eerst opnieuw. */
const VERS_MS = 30_000;

export class Schrijver {
  constructor(private readonly o: SchrijverOpties) {}

  /** Een boek met de indeling die nu geldt. */
  private boekVan(snapshot: Snapshot, vandaag: string): Boek {
    return this.o.indeling ? new Boek(snapshot, vandaag, this.o.indeling(snapshot)) : new Boek(snapshot, vandaag);
  }

  private snapshot(): Snapshot {
    const snapshot = this.o.gegevens.huidig?.snapshot;
    if (!snapshot) throw new HttpFout(503, 'De actuele stand is niet beschikbaar.');
    return snapshot;
  }

  private datumVoorSchrijven(datum: string, boek: Boek): void {
    if (datum > boek.vandaag) throw new HttpFout(400, 'Een stand kan niet in de toekomst liggen.');
  }

  private rekeningNa(id: string): Account {
    const a = this.o.gegevens.huidig?.snapshot.accounts.find((a) => a.id === id);
    if (!a) throw new HttpFout(502, 'Actual heeft de rekeningwijziging niet verwerkt.');
    return a;
  }

  private noteerRekening(
    omschrijving: string,
    rekening: RekeningWijziging,
  ): RekeningWijzigenUitkomst & { groep: string } {
    const groep = this.o.log.noteer({
      omschrijving,
      wijzigingen: [],
      regel: null,
      rekening: structuredClone(rekening),
    });
    return { groep: groep.id, rekeningId: rekening.na.id, aantal: 1 };
  }

  maakRekening(invoer: RekeningMakenInvoer): Promise<RekeningWijzigenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const parsed = RekeningMakenInvoerSchema.safeParse(invoer);
      if (!parsed.success) throw new HttpFout(400, 'Controleer de rekeningnaam, datum en het bedrag in hele centen.');
      const { naam, buitenBudget, beginsaldo, datum } = parsed.data;
      await this.o.gegevens.laad();
      const { boek } = await this.verseStand();
      vereisNaam(boek, naam);
      this.datumVoorSchrijven(datum, boek);
      const inkomen =
        boek.snapshot.categories.find((c) => c.is_income && c.name.toLowerCase() === 'starting balances') ??
        boek.snapshot.categories.find((c) => c.is_income);
      if (!buitenBudget && beginsaldo !== 0 && !inkomen)
        throw new HttpFout(409, 'Actual heeft geen inkomenscategorie voor het beginsaldo.');
      const intentId = `nieuw:${randomUUID()}`;
      const boeking: Transaction | undefined =
        beginsaldo === 0
          ? undefined
          : {
              id: randomUUID(),
              account: intentId,
              date: datum,
              amount: beginsaldo,
              category: buitenBudget ? null : (inkomen?.id ?? null),
              payee: null,
              notes: 'Beginsaldo via Fin OS',
              starting_balance_flag: true,
              is_parent: false,
              cleared: true,
              reconciled: false,
            };
      const verwacht: Account = {
        id: intentId,
        name: naam,
        offbudget: buitenBudget,
        closed: false,
        gekoppeld: false,
        balance_current: null,
      };
      const uitkomst = this.noteerRekening(`Rekening ${naam} toevoegen`, {
        soort: 'toevoegen',
        voor: null,
        na: verwacht,
        ...(boeking ? { boeking } : {}),
      });
      const id = await this.o.bron.maakRekening(naam, buitenBudget);
      verwacht.id = id;
      if (boeking) boeking.account = id;
      // Niet in-place het oude logobject veranderen: bij append-failure moet het unresolved intent intact blijven.
      this.o.log.bevestigRekening(uitkomst.groep, {
        soort: 'toevoegen',
        voor: null,
        na: { ...verwacht },
        ...(boeking ? { boeking: { ...boeking } } : {}),
      });
      if (boeking) await this.o.bron.voegBoeking(boeking);
      await this.o.gegevens.laad();
      const na = this.rekeningNa(id);
      const nieuwBoek = this.boekVan(this.snapshot(), boek.vandaag);
      const gemaakt = boeking ? nieuwBoek.snapshot.tx.find((t) => t.id === boeking.id) : undefined;
      if (
        na.name !== naam ||
        na.offbudget !== buitenBudget ||
        na.closed ||
        nieuwBoek.saldo(id) !== beginsaldo ||
        (boeking && (!gemaakt || !zelfdeBoeking(gemaakt, boeking)))
      ) {
        throw new HttpFout(502, 'Actual heeft de rekening of het beginsaldo niet juist verwerkt.');
      }
      this.o.log.bevestigRekening(uitkomst.groep, {
        soort: 'toevoegen',
        voor: null,
        na: structuredClone(na),
        ...(gemaakt ? { boeking: structuredClone(gemaakt) } : {}),
      });
      return { ...uitkomst, rekeningId: id };
    });
  }

  wijzigRekeningNaam(id: string, naam: string): Promise<RekeningWijzigenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const parsed = RekeningNaamInvoerSchema.safeParse({ naam });
      if (!parsed.success) throw new HttpFout(400, 'Kies een rekeningnaam van 1 tot 80 tekens.');
      naam = parsed.data.naam;
      await this.o.gegevens.laad();
      const { boek } = await this.verseStand();
      const voor = vereisRekening(boek, id, 'naam');
      if (voor.name === naam) return { groep: null, rekeningId: id, aantal: 0 };
      vereisNaam(boek, naam, id);
      const uitkomst = this.noteerRekening(`${voor.name} hernoemd naar ${naam}`, {
        soort: 'naam',
        voor,
        na: { ...voor, name: naam },
      });
      await this.o.bron.wijzigRekening(id, { name: naam });
      await this.o.gegevens.laad();
      const na = this.rekeningNa(id);
      if (!zelfdeRekening(na, { ...voor, name: naam }))
        throw new HttpFout(502, 'Actual heeft de naamwijziging niet verwerkt.');
      return uitkomst;
    });
  }

  werkRekeningStandBij(id: string, invoer: RekeningStandInvoer): Promise<RekeningWijzigenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const parsed = RekeningStandInvoerSchema.safeParse(invoer);
      if (!parsed.success) throw new HttpFout(400, 'Controleer de datum en het bedrag in hele centen.');
      const { saldo, datum } = parsed.data;
      await this.o.gegevens.laad();
      const { boek } = await this.verseStand();
      const voor = vereisRekening(boek, id, 'stand');
      this.datumVoorSchrijven(datum, boek);
      const huidig = boek.snapshot.tx
        .filter((t) => t.account === id && !t.is_parent && t.date <= datum)
        .reduce((som, t) => som + t.amount, 0);
      const verschil = saldo - huidig;
      if (!Number.isSafeInteger(huidig) || !Number.isSafeInteger(verschil))
        throw new HttpFout(400, 'De standcorrectie is te groot.');
      if (verschil === 0) return { groep: null, rekeningId: id, aantal: 0 };
      const boeking: Transaction = {
        id: randomUUID(),
        account: id,
        date: datum,
        amount: verschil,
        category: null,
        payee: null,
        notes: 'Stand bijgewerkt via Fin OS',
        starting_balance_flag: false,
        is_parent: false,
        cleared: true,
        reconciled: false,
      };
      const uitkomst = this.noteerRekening(`Stand van ${voor.name} bijgewerkt`, {
        soort: 'stand',
        voor,
        na: voor,
        boeking,
      });
      await this.o.bron.voegBoeking(boeking);
      await this.o.gegevens.laad();
      const snapshot = this.snapshot();
      const gemaakt = snapshot.tx.find((t) => t.id === boeking.id);
      const standNa = snapshot.tx
        .filter((t) => t.account === id && !t.is_parent && t.date <= datum)
        .reduce((som, t) => som + t.amount, 0);
      if (!gemaakt || !zelfdeBoeking(gemaakt, boeking) || standNa !== saldo) {
        throw new HttpFout(502, 'Actual heeft de stand niet juist verwerkt.');
      }
      this.o.log.bevestigRekening(uitkomst.groep, {
        soort: 'stand',
        voor,
        na: this.rekeningNa(id),
        boeking: structuredClone(gemaakt),
      });
      return uitkomst;
    });
  }

  sluitRekening(id: string): Promise<RekeningWijzigenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      await this.o.gegevens.laad();
      const { boek } = await this.verseStand();
      const voor = vereisRekening(boek, id, 'sluiten');
      const uitkomst = this.noteerRekening(`Rekening ${voor.name} gesloten`, {
        soort: 'sluiten',
        voor,
        na: { ...voor, closed: true },
      });
      await this.o.bron.wijzigRekening(id, { closed: true });
      await this.o.gegevens.laad();
      const na = this.rekeningNa(id);
      if (!zelfdeRekening(na, { ...voor, closed: true }))
        throw new HttpFout(502, 'Actual heeft het sluiten niet verwerkt.');
      return uitkomst;
    });
  }

  private async draaiRekeningTerug(w: RekeningWijziging): Promise<TerugdraaiUitkomst> {
    const voor = w.voor;
    if (w.na.id.startsWith('nieuw:'))
      throw new HttpFout(
        409,
        'De rekeningaanmaak is niet volledig bevestigd. Controleer deze poging handmatig in Actual; er wordt niets verwijderd.',
      );
    const snapshot = this.snapshot();
    const a = snapshot.accounts.find((a) => a.id === w.na.id);
    const overslaan = { teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: false };
    if (!a || a.gekoppeld || a.balance_current !== null) return overslaan;
    if (w.soort === 'stand' ? !a.offbudget || a.closed : !zelfdeRekening(a, w.na)) return overslaan;
    if (
      w.soort === 'naam' &&
      voor &&
      snapshot.accounts.some((r) => r.id !== a.id && r.name.toLowerCase() === voor.name.toLowerCase())
    )
      return overslaan;
    const t = w.boeking ? snapshot.tx.find((t) => t.id === w.boeking?.id) : undefined;
    if (w.boeking && (t ? !zelfdeBoeking(t, w.boeking) : w.soort !== 'toevoegen')) return overslaan;
    if (w.soort === 'toevoegen') {
      // Ook overboekingen die naar deze rekening verwijzen verhinderen verwijderen.
      const transferPayees = new Set(snapshot.payees.filter((p) => p.transfer_acct === a.id).map((p) => p.id));
      if (
        snapshot.tx.some(
          (t) => (t.account === a.id && t.id !== w.boeking?.id) || (t.payee && transferPayees.has(t.payee)),
        )
      )
        return overslaan;
    }
    if (w.boeking && t) await this.o.bron.verwijderBoeking(w.boeking.id);
    if (w.soort === 'toevoegen') {
      await this.o.gegevens.laad();
      const vers = this.snapshot();
      const account = vers.accounts.find((r) => r.id === a.id);
      const payees = new Set(vers.payees.filter((p) => p.transfer_acct === a.id).map((p) => p.id));
      if (
        !account ||
        !zelfdeRekening(account, w.na) ||
        vers.tx.some((t) => t.account === a.id || (t.payee && payees.has(t.payee)))
      ) {
        throw new HttpFout(409, 'De rekening is intussen gewijzigd. De rekening en nieuwe boekingen blijven behouden.');
      }
      await this.o.bron.verwijderRekening(a.id);
    } else if (w.soort === 'naam' && w.voor) await this.o.bron.wijzigRekening(a.id, { name: w.voor.name });
    else if (w.soort === 'sluiten' && w.voor) await this.o.bron.wijzigRekening(a.id, { closed: w.voor.closed });
    await this.o.gegevens.laad();
    const na = this.snapshot();
    const rekening = na.accounts.find((r) => r.id === a.id);
    if (
      (w.boeking && na.tx.some((t) => t.id === w.boeking?.id)) ||
      (w.soort === 'toevoegen'
        ? Boolean(rekening)
        : !rekening || !voor || !zelfdeRekening(rekening, w.soort === 'stand' ? a : voor))
    ) {
      throw new HttpFout(502, 'Actual heeft de rekeningwijziging niet teruggedraaid.');
    }
    return { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false };
  }

  /**
   * De stand van dit moment. Wat jij in Actual zelf hebt veranderd sinds de
   * laatste verversing mag niet stilletjes worden overschreven, dus een stand
   * die ouder is dan een halve minuut lezen we eerst opnieuw.
   */
  private async verseStand(): Promise<{ huidig: Huidig; boek: Boek }> {
    const oud = this.o.gegevens.huidig;
    if (!oud || this.o.nu().getTime() - oud.geladen.getTime() > VERS_MS) {
      try {
        await this.o.gegevens.laad();
      } catch (fout) {
        const reden = fout instanceof Error ? fout.message : String(fout);
        throw new HttpFout(503, `De laatste stand uit Actual kon niet worden gelezen: ${reden}`);
      }
    }
    const huidig = this.o.gegevens.huidig;
    if (!huidig) throw new HttpFout(503, this.o.gegevens.fout ?? 'Nog aan het laden');
    return { huidig, boek: this.boekVan(huidig.snapshot, amsterdamseDatum(this.o.nu())) };
  }

  /** Wat er na het schrijven werkelijk in Actual staat: de categorie of de notitie van een transactie. */
  private waardeNa(id: string, veld: WijzigingRegel['veld']): string | null | undefined {
    const t = this.o.gegevens.huidig?.snapshot.tx.find((x) => x.id === id);
    if (!t) return undefined;
    return veld === 'notitie' ? (t.notes ?? null) : (t.category ?? null);
  }

  private categorieNa(id: string): string | null | undefined {
    return this.waardeNa(id, undefined);
  }

  /** Controleert of de wijzigingen er echt staan; geeft de transacties terug waar het niet zo is. */
  private nietVerwerkt(
    verwacht: ReadonlyArray<{ id: string; categorie: string | null } | { id: string; notitie: string | null }>,
  ): string[] {
    return verwacht
      .filter((w) =>
        'notitie' in w ? this.waardeNa(w.id, 'notitie') !== w.notitie : this.categorieNa(w.id) !== w.categorie,
      )
      .map((w) => w.id);
  }

  private regelVoor(boek: Boek, w: Wijziging): WijzigingRegel {
    const rij = maakRij(boek, w.t);
    return { transactie: w.t.id, naam: rij.naam, datum: rij.datum, bedrag: rij.bedrag, voor: w.voor, na: w.na };
  }

  /** Eén categorie op meerdere transacties zetten (of weghalen met `null`). */
  categoriseer(ids: readonly string[], categorie: string | null): Promise<CategoriseerUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const plan = planCategorisering(boek, ids, categorie);
      if (plan.wijzigingen.length === 0) return { groep: null, aantal: 0, ongewijzigd: plan.ongewijzigd };

      const regels = plan.wijzigingen.map((w) => this.regelVoor(boek, w));
      const naam = categorie ? (boek.categorie(categorie)?.name ?? 'de gekozen categorie') : null;
      const eerste = regels[0];
      const groep = this.o.log.noteer({
        omschrijving:
          regels.length === 1 && eerste
            ? `${eerste.naam} ${naam ? `naar ${naam}` : 'zonder categorie'}`
            : `${meervoud(regels.length, 'transactie', 'transacties')} ${naam ? `naar ${naam}` : 'zonder categorie'}`,
        wijzigingen: regels,
        regel: null,
      });
      await this.o.bron.zetCategorieen(plan.wijzigingen.map((w) => ({ id: w.t.id, categorie: w.na })));
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(plan.wijzigingen.map((w) => ({ id: w.t.id, categorie: w.na })));
      if (mis.length > 0) {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'wijziging', 'wijzigingen')} niet verwerkt.`);
      }
      return { groep: groep.id, aantal: regels.length, ongewijzigd: plan.ongewijzigd };
    });
  }

  /**
   * Transacties markeren als eenmalig, of dat weghalen: het label `#eenmalig`
   * achter hun notitie in Actual. Alleen transacties die een categorie kunnen
   * hebben; één onbekende of ongeschikte transactie weigert de hele selectie.
   */
  zetEenmalig(invoer: EenmaligInvoer): Promise<CategoriseerUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const perId = new Map(boek.tx.map((t) => [t.id, t]));
      const gekozen = invoer.ids.map((id) => {
        const t = perId.get(id);
        if (!t) {
          const ouder = boek.snapshot.tx.some((x) => x.id === id && x.is_parent);
          throw ouder
            ? new HttpFout(409, 'Dit is een gesplitste transactie: markeer de delen.')
            : new HttpFout(404, 'Een van de transacties bestaat niet (meer), of ligt in de toekomst.');
        }
        if (!boek.kanIndelen(t))
          throw new HttpFout(
            409,
            'Een overboeking, beginsaldo of rekening buiten budget telt nooit mee in gemiddelden.',
          );
        return t;
      });
      const wijzigen = gekozen.filter((t) => boek.eenmalig(t) !== invoer.eenmalig);
      const ongewijzigd = gekozen.length - wijzigen.length;
      if (wijzigen.length === 0) return { groep: null, aantal: 0, ongewijzigd };

      const regels: WijzigingRegel[] = wijzigen.map((t) => {
        const rij = maakRij(boek, t);
        const voor = t.notes ?? null;
        const na = invoer.eenmalig ? metEenmalig(voor) : zonderEenmalig(voor);
        return { transactie: t.id, veld: 'notitie', naam: rij.naam, datum: rij.datum, bedrag: rij.bedrag, voor, na };
      });
      const eerste = regels[0];
      const wat = invoer.eenmalig ? 'telt niet mee in gemiddelden' : 'telt weer mee in gemiddelden';
      const groep = this.o.log.noteer({
        omschrijving:
          regels.length === 1 && eerste
            ? `${eerste.naam} ${wat}`
            : `${meervoud(regels.length, 'transactie', 'transacties')} ${wat.replace('telt', 'tellen')}`,
        wijzigingen: regels,
        regel: null,
      });
      const verwacht = regels.map((r) => ({ id: r.transactie, notitie: r.na }));
      await this.o.bron.zetNotities(verwacht);
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(verwacht);
      if (mis.length > 0) {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'wijziging', 'wijzigingen')} niet verwerkt.`);
      }
      return { groep: groep.id, aantal: regels.length, ongewijzigd };
    });
  }

  /**
   * Transacties buiten inkomen en uitgaven houden (`#nietmeetellen` in de
   * notitie), of ze weer laten meetellen. Zelfde pad als eenmalig: plan, log,
   * schrijven, controleren; terug te draaien.
   */
  zetMeetellen(invoer: MeetellenInvoer): Promise<CategoriseerUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const perId = new Map(boek.tx.map((t) => [t.id, t]));
      const gekozen = invoer.ids.map((id) => {
        const t = perId.get(id);
        if (!t) {
          const ouder = boek.snapshot.tx.some((x) => x.id === id && x.is_parent);
          throw ouder
            ? new HttpFout(409, 'Dit is een gesplitste transactie: markeer de delen.')
            : new HttpFout(404, 'Een van de transacties bestaat niet (meer), of ligt in de toekomst.');
        }
        if (!boek.kanIndelen(t))
          throw new HttpFout(409, 'Een overboeking, beginsaldo of rekening buiten budget telt al niet mee.');
        return t;
      });
      const wijzigen = gekozen.filter((t) => boek.nietMeetellen(t) === invoer.meetellen);
      const ongewijzigd = gekozen.length - wijzigen.length;
      if (wijzigen.length === 0) return { groep: null, aantal: 0, ongewijzigd };

      const regels: WijzigingRegel[] = wijzigen.map((t) => {
        const rij = maakRij(boek, t);
        const voor = t.notes ?? null;
        const na = invoer.meetellen ? zonderNietMeetellen(voor) : metNietMeetellen(voor);
        return { transactie: t.id, veld: 'notitie', naam: rij.naam, datum: rij.datum, bedrag: rij.bedrag, voor, na };
      });
      const eerste = regels[0];
      const wat = invoer.meetellen
        ? 'telt weer mee in inkomsten en uitgaven'
        : 'telt niet mee in inkomsten en uitgaven';
      const groep = this.o.log.noteer({
        omschrijving:
          regels.length === 1 && eerste
            ? `${eerste.naam} ${wat}`
            : `${meervoud(regels.length, 'transactie', 'transacties')} ${wat.replace('telt', 'tellen')}`,
        wijzigingen: regels,
        regel: null,
      });
      const verwacht = regels.map((r) => ({ id: r.transactie, notitie: r.na }));
      await this.o.bron.zetNotities(verwacht);
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(verwacht);
      if (mis.length > 0) {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'wijziging', 'wijzigingen')} niet verwerkt.`);
      }
      return { groep: groep.id, aantal: regels.length, ongewijzigd };
    });
  }

  /** Begroot per maand en categorie zoals het nu in Actual staat (in het budgettype dat nu geldt). */
  private begrootNu(): Map<string, number> {
    const kaart = new Map<string, number>();
    for (const m of this.snapshot().budget?.maanden ?? []) {
      for (const r of m.regels) kaart.set(`${m.maand}|${r.categorie}`, r.begroot);
    }
    return kaart;
  }

  /**
   * Het plan in Actual zetten: het budgettype naar tracking (het envelopbudget
   * blijft in Actual bewaard en komt terug bij terugdraaien) en per categorie
   * het maandbedrag uit het voorstel of jouw concept, voor de twaalf planmaanden.
   * Alleen wat verschilt wordt geschreven; alles staat vooraf in het log.
   */
  budgetToepassen(
    lagen: ReadonlyMap<string, BudgetLaag>,
    eigenBedragen: ReadonlyMap<string, number>,
  ): Promise<BudgetToepassenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      this.o.log.controleerSchrijfbaar();
      const { boek } = await this.verseStand();
      const ruw = boek.snapshot.budget;
      if (!ruw) throw new HttpFout(503, 'Het budget uit Actual is niet beschikbaar.');
      const voorstel = budgetVoorstel(boek, lagen, eigenBedragen);
      const maanden = Array.from({ length: 12 }, (_, i) => plusMaanden(voorstel.plan.van, i));
      const doel = voorstel.lagen.flatMap((l) => l.categorieen.map((c) => ({ categorie: c.id, bedrag: c.bedrag })));
      const omzetten = ruw.soort !== 'tracking';
      const basis = { van: voorstel.plan.van, tot: voorstel.plan.tot, omgezet: omzetten };

      // Wat al zo staat hoeft niet; zonder omzetten weten we dat vooraf.
      if (!omzetten) {
        const nu = this.begrootNu();
        const nodig = maanden.some((m) => doel.some((d) => (nu.get(`${m}|${d.categorie}`) ?? 0) !== d.bedrag));
        if (!nodig) return { groep: null, aantal: 0, ...basis };
      }

      const wijziging: BudgetWijziging = { soortVoor: ruw.soort, soortNa: 'tracking', bedragen: [] };
      const groep = this.o.log.noteer({
        omschrijving: `Budget ${voorstel.plan.van} t/m ${voorstel.plan.tot} in Actual gezet${omzetten ? ' (tracking-budget)' : ''}`,
        wijzigingen: [],
        regel: null,
        budget: wijziging,
      });
      if (omzetten) {
        await this.o.bron.zetBudgetSoort('tracking');
        await this.o.gegevens.laad();
        if (this.snapshot().budget?.soort !== 'tracking') {
          throw new HttpFout(
            502,
            'Actual heeft het budgettype niet omgezet. Controleer deze poging in het wijzigingslog.',
          );
        }
      }
      // Pas nu zijn de bedragen van het tracking-budget te lezen: dat is het "voor".
      const nu = this.begrootNu();
      const bedragen = maanden.flatMap((maand) =>
        doel
          .map((d) => ({ maand, categorie: d.categorie, voor: nu.get(`${maand}|${d.categorie}`) ?? 0, na: d.bedrag }))
          .filter((b) => b.voor !== b.na),
      );
      this.o.log.bevestigBudget(groep.id, { ...wijziging, bedragen });
      await this.o.bron.zetBudgetBedragen(
        bedragen.map((b) => ({ maand: b.maand, categorie: b.categorie, bedrag: b.na })),
      );
      await this.o.gegevens.laad();
      const na = this.begrootNu();
      const mis = bedragen.filter((b) => (na.get(`${b.maand}|${b.categorie}`) ?? 0) !== b.na);
      if (mis.length > 0 || this.snapshot().budget?.soort !== 'tracking') {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'bedrag', 'bedragen')} niet verwerkt.`);
      }
      return { groep: groep.id, aantal: bedragen.length, ...basis };
    });
  }

  /** Een budgetwijziging terugdraaien: bedragen die nog zo staan terug, en het budgettype terug. */
  private async draaiBudgetTerug(w: BudgetWijziging): Promise<TerugdraaiUitkomst> {
    const huidig = this.snapshot().budget;
    // Heb je intussen zelf het budgettype gewisseld, dan laten we alles zoals jij het zette.
    if (!huidig || huidig.soort !== w.soortNa) {
      return { teruggedraaid: 0, overgeslagen: w.bedragen.length + 1, regelVerwijderd: false };
    }
    const nu = this.begrootNu();
    const terug = w.bedragen.filter((b) => (nu.get(`${b.maand}|${b.categorie}`) ?? 0) === b.na);
    const overgeslagen = w.bedragen.length - terug.length;
    if (terug.length > 0) {
      await this.o.bron.zetBudgetBedragen(
        terug.map((b) => ({ maand: b.maand, categorie: b.categorie, bedrag: b.voor })),
      );
      await this.o.gegevens.laad();
      const na = this.begrootNu();
      if (terug.some((b) => (na.get(`${b.maand}|${b.categorie}`) ?? 0) !== b.voor)) {
        throw new HttpFout(502, 'Actual heeft de budgetbedragen niet teruggezet.');
      }
    }
    if (w.soortVoor !== w.soortNa) {
      await this.o.bron.zetBudgetSoort(w.soortVoor);
      await this.o.gegevens.laad();
      if (this.snapshot().budget?.soort !== w.soortVoor) {
        throw new HttpFout(502, 'Actual heeft het budgettype niet teruggezet.');
      }
    }
    return { teruggedraaid: terug.length, overgeslagen, regelVerwijderd: false };
  }

  /**
   * Een bevestigde reeks als terugkerende post in Actual zetten. De post boekt
   * zelf niets; Actual koppelt de echte transactie van de bank eraan.
   */
  maakSchema(sleutel: string, oordelen: Oordelen): Promise<SchemaMakenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const reeks = herkenTerugkerend(boek, oordelen).reeksen.find((r) => r.sleutel === sleutel);
      if (!reeks) throw new HttpFout(404, 'Deze reeks is niet (meer) herkend.');
      if (reeks.gebruiker !== 'bevestigd') throw new HttpFout(400, 'Bevestig de reeks eerst.');
      if (reeks.schema) throw new HttpFout(409, `Er staat al een terugkerende post in Actual: "${reeks.schema.naam}".`);
      if (!reeks.betalerId) throw new HttpFout(400, 'Deze reeks heeft geen vaste tegenpartij in Actual.');
      const namen = new Set((boek.snapshot.schedules ?? []).map((s) => s.name ?? ''));
      const plan = schemaPlan(reeks, `schema-${randomUUID()}`, vrijeNaam(reeks, namen));
      const { datum: _datum, ...vast } = plan;
      const groep = this.o.log.noteer({
        omschrijving: `Terugkerende post "${plan.naam}" in Actual gezet`,
        wijzigingen: [],
        regel: null,
        schema: { ...vast, sleutel },
      });
      if ((await this.o.bron.maakSchema(plan)) !== plan.id) {
        throw new HttpFout(502, 'Actual heeft de terugkerende post niet met het afgesproken id gemaakt.');
      }
      await this.o.gegevens.laad();
      const gelezen = (this.snapshot().schedules ?? []).find((s) => s.id === plan.id);
      if (!gelezen || !zelfdeSchema(gelezen, plan)) {
        throw new HttpFout(502, 'Actual heeft de terugkerende post niet (goed) verwerkt.');
      }
      return { groep: groep.id, schema: plan.id, naam: plan.naam };
    });
  }

  /** Haalt een post weg die wij maakten, maar alleen als hij nog precies zo is. */
  private async draaiSchemaTerug(w: SchemaWijziging): Promise<TerugdraaiUitkomst> {
    const nu = (this.snapshot().schedules ?? []).find((s) => s.id === w.id);
    if (!nu) return { teruggedraaid: 0, overgeslagen: 0, regelVerwijderd: false };
    if (!zelfdeSchema(nu, w)) return { teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: false };
    await this.o.bron.verwijderSchema(w.id);
    await this.o.gegevens.laad();
    if ((this.snapshot().schedules ?? []).some((s) => s.id === w.id)) {
      throw new HttpFout(502, 'Actual heeft de terugkerende post niet verwijderd.');
    }
    return { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false };
  }

  /**
   * Een uitgavencategorie toevoegen, in een bestaande groep of in een nieuwe
   * groep. Actual kiest het id zelf, dus het log legt de naam vast; terugdraaien
   * haalt de categorie (en een groep die erbij gemaakt werd) weer weg zolang er
   * niets op staat.
   */
  maakCategorie(naam: string, groepNaam: string): Promise<CategorieMakenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const s = boek.snapshot;
      const gelijk = (a: string, b: string) => a.localeCompare(b, 'nl', { sensitivity: 'base' }) === 0;
      const dubbel = s.categories.find((c) => gelijk(c.name, naam));
      if (dubbel) throw new HttpFout(409, `Er is al een categorie "${dubbel.name}".`);
      const groep = s.groups.find((g) => gelijk(g.name, groepNaam));
      if (groep && s.categories.some((c) => c.group_id === groep.id && c.is_income)) {
        throw new HttpFout(400, `"${groep.name}" is een groep voor inkomsten; kies een andere groep.`);
      }
      const groepNieuw = !groep;
      const groepNaamNu = groep?.name ?? groepNaam;
      const logGroep = this.o.log.noteer({
        omschrijving: groepNieuw
          ? `Categorie "${naam}" toegevoegd in de nieuwe groep "${groepNaamNu}"`
          : `Categorie "${naam}" toegevoegd aan "${groepNaamNu}"`,
        wijzigingen: [],
        regel: null,
        categorie: { naam, groep: groepNaamNu, groepNieuw },
      });
      const { categorieId } = await this.o.bron.maakCategorie(naam, groep ? { id: groep.id } : { nieuw: groepNaam });
      await this.o.gegevens.laad();
      const na = this.snapshot();
      const c = na.categories.find((x) => x.id === categorieId);
      const g = c ? na.groups.find((x) => x.id === c.group_id) : undefined;
      if (!c || c.name !== naam || !g || g.name !== groepNaamNu || c.is_income) {
        throw new HttpFout(502, 'Actual heeft de categorie niet (goed) gemaakt.');
      }
      return { groep: logGroep.id, id: c.id, naam, groepNaam: groepNaamNu, groepNieuw };
    });
  }

  /** Wat er aan een categorie hangt: transacties, regels en maanden met een begroot bedrag. */
  categorieGebruik(id: string): Promise<CategorieGebruik> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const s = boek.snapshot;
      const c = s.categories.find((x) => x.id === id);
      if (!c) throw new HttpFout(404, 'Deze categorie bestaat niet (meer).');
      const regels = (await this.o.bron.alleRegels()).filter((r) =>
        r.actions.some((a) => a.field === 'category' && a.value === id),
      );
      return {
        id,
        naam: c.name,
        transacties: s.tx.filter((t) => t.category === id && !t.is_parent).length,
        regels: regels.length,
        begroteMaanden: (s.budget?.maanden ?? []).filter((m) =>
          m.regels.some((r) => r.categorie === id && r.begroot !== 0),
        ).length,
      };
    });
  }

  /**
   * Categorie `vanId` samenvoegen met `naarId`: elke transactie en elke regel
   * gaat naar `naar`, en `van` wordt verborgen (niet verwijderd: een verwijderde
   * categorie komt in Actual alleen met een nieuw id terug, een verborgen
   * categorie gewoon weer tevoorschijn). Alles staat vooraf in het log en is terug
   * te draaien.
   */
  voegCategorieSamen(vanId: string, naarId: string): Promise<CategorieSamenvoegenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const s = boek.snapshot;
      const van = s.categories.find((c) => c.id === vanId);
      const naar = s.categories.find((c) => c.id === naarId);
      if (!van || !naar) throw new HttpFout(404, 'Een van de categorieën bestaat niet (meer).');
      if (van.id === naar.id) throw new HttpFout(400, 'Kies een andere categorie om mee samen te voegen.');
      if (naar.hidden) throw new HttpFout(400, `"${naar.name}" is verborgen; kies een zichtbare categorie.`);
      if (van.is_income !== naar.is_income) {
        throw new HttpFout(
          400,
          'Inkomsten en uitgaven kunnen niet in één categorie: kies een categorie van dezelfde soort.',
        );
      }
      const transacties = s.tx.filter((t) => t.category === van.id && !t.is_parent);
      const regels = (await this.o.bron.alleRegels())
        .filter((r) => r.actions.some((a) => a.field === 'category' && a.value === van.id))
        .map((voor) => ({
          voor,
          na: {
            ...voor,
            actions: voor.actions.map((a) =>
              a.field === 'category' && a.value === van.id ? { ...a, value: naar.id } : a,
            ),
          },
        }));
      const wijzigingen: WijzigingRegel[] = transacties.map((t) => {
        const rij = maakRij(boek, t);
        return { transactie: t.id, naam: rij.naam, datum: rij.datum, bedrag: rij.bedrag, voor: van.id, na: naar.id };
      });
      const groep = this.o.log.noteer({
        omschrijving: `"${van.name}" samengevoegd met "${naar.name}"`,
        wijzigingen,
        regel: null,
        samenvoeging: { van: van.id, naar: naar.id, regels },
      });
      if (wijzigingen.length > 0) {
        await this.o.bron.zetCategorieen(wijzigingen.map((w) => ({ id: w.transactie, categorie: naar.id })));
      }
      for (const r of regels) await this.o.bron.zetRegel(r.na);
      await this.o.bron.verbergCategorie(van.id, true);
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(wijzigingen.map((w) => ({ id: w.transactie, categorie: naar.id })));
      const verborgen = this.snapshot().categories.find((c) => c.id === van.id)?.hidden;
      if (mis.length > 0 || !verborgen) {
        throw new HttpFout(
          502,
          'Actual heeft het samenvoegen niet (helemaal) verwerkt. Draai het terug onder Recente wijzigingen.',
        );
      }
      return { groep: groep.id, transacties: wijzigingen.length, regels: regels.length };
    });
  }

  /** Haalt een toegevoegde categorie weg, maar alleen als er niets (meer) op staat. */
  private async draaiCategorieTerug(w: CategorieToevoeging): Promise<TerugdraaiUitkomst> {
    const s = this.snapshot();
    const groep = s.groups.find((g) => g.name === w.groep);
    const c = groep ? s.categories.find((x) => x.name === w.naam && x.group_id === groep.id) : undefined;
    if (!groep || !c) return { teruggedraaid: 0, overgeslagen: 0, regelVerwijderd: false };
    const regels = await this.o.bron.alleRegels();
    const inGebruik =
      s.tx.some((t) => t.category === c.id) ||
      regels.some((r) => r.actions.some((a) => a.field === 'category' && a.value === c.id)) ||
      (s.budget?.maanden ?? []).some((m) => m.regels.some((r) => r.categorie === c.id && r.begroot !== 0));
    if (inGebruik) {
      throw new HttpFout(
        409,
        `Op "${w.naam}" staan intussen transacties, een regel of een budget. Haal die eerst weg; dan kan de categorie weg.`,
      );
    }
    const groepOok = w.groepNieuw && !s.categories.some((x) => x.group_id === groep.id && x.id !== c.id);
    await this.o.bron.verwijderCategorie(c.id, groepOok ? groep.id : null);
    await this.o.gegevens.laad();
    if (this.snapshot().categories.some((x) => x.id === c.id)) {
      throw new HttpFout(502, 'Actual heeft de categorie niet verwijderd.');
    }
    return { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false };
  }

  /** De voorgestelde omzetting van de categorieën, met de gevolgen; wijzigt niets. */
  categorieVoorbeeld(): Promise<CategorieOmzetting> {
    return this.o.gegevens.serieel(async () => (await this.categoriePlan()).voorbeeld);
  }

  private async categoriePlan() {
    const { boek } = await this.verseStand();
    const s = boek.snapshot;
    const regels = await this.o.bron.alleRegels();
    const plan = planOmzetting(s, CATEGORIEVOORSTEL, regels);
    const groepNaam = new Map(s.groups.map((g) => [g.id, g.name]));
    const pad = (id: string) => {
      const c = s.categories.find((x) => x.id === id);
      return c ? `${groepNaam.get(c.group_id) ?? '?'}/${c.name}` : id;
    };
    // Al omgezet: elke categorie uit het voorstel bestaat (een systeemcategorie houdt haar naam). Wat je daarna
    // zelf toevoegt (Instellingen > Categorieën) mag erbij staan.
    const nieuwePaden = new Set(
      CATEGORIEVOORSTEL.groepen.flatMap((g) =>
        g.categorieen.map((c) => `${g.naam}/${c.systeem ? (c.van[0]?.split('/')[1] ?? c.naam) : c.naam}`),
      ),
    );
    const huidig = new Set(s.categories.map((c) => pad(c.id)));
    const klaar = [...nieuwePaden].every((p) => huidig.has(p));
    if (klaar) {
      plan.fouten = [];
      plan.stappen = [];
    }

    // De gevolgen: het plan op een kopie toepassen en de uitgaven per maand naast elkaar leggen.
    const na = structuredClone(s);
    if (plan.fouten.length === 0) pasToe(na, structuredClone(regels), plan.stappen);
    const indeling = boek.indeling;
    const naBoek = new Boek(na, boek.vandaag, indeling);
    const maand = maandVan(boek.vandaag);
    const maanden = Array.from({ length: 12 }, (_, i) => plusMaanden(maand, i - 12));
    const eerste = maanden[0] ?? maand;
    const uitPer = (b: Boek, filter: (catId: string | null) => boolean = () => true) =>
      rond(
        -b.tx
          .filter(
            (t) =>
              b.soort(t) === 'uit' &&
              maandVan(t.date) >= eerste &&
              maandVan(t.date) < maand &&
              filter(t.category ?? null),
          )
          .reduce((som, t) => som + t.amount, 0) / 12,
      );
    const teltAnders = s.categories.flatMap((c) => {
      const t = s.tx.find((x) => x.category === c.id && boek.kanIndelen(x));
      if (!t) return [];
      const voor = boek.soort(t);
      const doel = plan.naar[c.id] ?? c.id;
      const naT = na.tx.find((x) => x.id === t.id);
      const nu = naT ? naBoek.soort(naT) : voor;
      if ((voor === 'uit') === (nu === 'uit') || voor === 'in' || nu === 'in') return [];
      const perMaand =
        voor === 'uit'
          ? uitPer(boek, (cat) => cat === c.id)
          : rond(
              -s.tx
                .filter(
                  (x) =>
                    x.category === c.id && boek.kanIndelen(x) && maandVan(x.date) >= eerste && maandVan(x.date) < maand,
                )
                .reduce((som, x) => som + x.amount, 0) / 12,
            );
      return [
        {
          naam: pad(c.id),
          van: voor === 'uit' ? 'uitgave' : 'geen uitgave',
          naar: nu === 'uit' ? 'uitgave' : 'geen uitgave',
          perMaand,
          doel,
        },
      ];
    });

    const txPer = new Map<string, number>();
    for (const t of s.tx) if (t.category && !t.is_parent) txPer.set(t.category, (txPer.get(t.category) ?? 0) + 1);
    const samen = plan.stappen.filter((x) => x.soort === 'samenvoegen');
    const begrotingen = (s.budget?.maanden ?? []).reduce(
      (n, m) => n + m.regels.filter((r) => r.begroot !== 0 && samen.some((x) => x.id === r.categorie)).length,
      0,
    );
    const voorbeeld: CategorieOmzetting = {
      klaar,
      voor: { categorieen: plan.telling.categorieenVoor, groepen: plan.telling.groepenVoor },
      na: { categorieen: plan.telling.categorieenNa, groepen: plan.telling.groepenNa },
      groepen: CATEGORIEVOORSTEL.groepen.map((g) => ({
        naam: g.naam,
        telt: g.telt_als,
        categorieen: g.categorieen.map((c) => ({
          naam: c.naam,
          van: c.van.map((v) => {
            const cat = s.categories.find((x) => pad(x.id) === v);
            return { naam: v, transacties: cat ? (txPer.get(cat.id) ?? 0) : 0 };
          }),
        })),
      })),
      gevolgen: {
        samengevoegd: samen.length,
        hernoemd: plan.stappen.filter((x) => x.soort === 'categorie-zetten').length,
        transactiesVerplaatst: samen.reduce((n, x) => n + (txPer.get(x.id) ?? 0), 0),
        regelsOmgezet: plan.stappen.filter((x) => x.soort === 'regel-omzetten').length,
        begrotingenOpgeteld: begrotingen,
        uitgavenPerMaand: { nu: uitPer(boek), na: uitPer(naBoek) },
        teltAnders: teltAnders.map(({ doel: _d, ...rest }) => rest),
      },
      fouten: plan.fouten,
      sleutel:
        plan.fouten.length > 0 || klaar
          ? ''
          : createHash('sha256').update(JSON.stringify(plan.stappen)).digest('hex').slice(0, 16),
    };
    return { voorbeeld, plan, regels, snapshot: s };
  }

  /**
   * De categorieën omzetten zoals in het voorbeeld met deze sleutel. Niet terug
   * te draaien via de app: daarvoor is het herstelpunt dat vooraf gemaakt wordt.
   */
  categorieenOmzetten(sleutel: string): Promise<CategorieOmzettingUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { voorbeeld, plan, snapshot: voor } = await this.categoriePlan();
      if (voorbeeld.fouten.length > 0) throw new HttpFout(400, voorbeeld.fouten.join(' '));
      if (voorbeeld.klaar) throw new HttpFout(400, 'De categorieën zijn al omgezet.');
      if (voorbeeld.sleutel !== sleutel) {
        throw new HttpFout(409, 'De administratie is intussen veranderd. Bekijk het voorstel opnieuw.');
      }
      const samengevoegd = plan.stappen.filter((x) => x.soort === 'samenvoegen').length;
      const groep = this.o.log.noteer({
        omschrijving: `Categorieën omgezet: ${plan.telling.categorieenVoor} → ${plan.telling.categorieenNa} in ${plan.telling.groepenNa} groepen`,
        wijzigingen: [],
        regel: null,
        categorieOmzetting: { stappen: plan.stappen.length, samengevoegd },
      });
      const nieuw = await this.o.bron.zetCategorieenOm(plan.stappen);
      await this.o.gegevens.laad();
      const na = this.snapshot();

      // Controle: precies de verwachte categorieën en groepen, elke transactie in de juiste categorie
      // met hetzelfde bedrag, geen regel naar een verdwenen categorie, en evenveel begroot per maand.
      const fouten: string[] = [];
      const groepNaam = new Map(na.groups.map((g) => [g.id, g.name]));
      const pad = (c: { name: string; group_id: string }) => `${groepNaam.get(c.group_id) ?? '?'}/${c.name}`;
      const verwacht = Object.entries(plan.verwacht);
      if (na.categories.length !== verwacht.length)
        fouten.push(`${na.categories.length} categorieën in plaats van ${verwacht.length}`);
      for (const [id, p] of verwacht) {
        const c = na.categories.find((x) => x.id === id);
        if (!c || pad(c) !== p) fouten.push(`categorie ${p} klopt niet`);
      }
      for (const [sleutelGroep, id] of Object.entries(nieuw))
        if (!na.groups.some((g) => g.id === id))
          fouten.push(`groep ${sleutelGroep.slice(nieuweGroep('').length)} ontbreekt`);
      const naTx = new Map(na.tx.map((t) => [t.id, t]));
      let verkeerd = 0;
      for (const t of voor.tx) {
        const n = naTx.get(t.id);
        const doel = t.category ? (plan.naar[t.category] ?? t.category) : t.category;
        if (!n || n.amount !== t.amount || (n.category ?? null) !== (doel ?? null)) verkeerd++;
      }
      if (verkeerd > 0 || na.tx.length !== voor.tx.length) fouten.push(`${verkeerd} transacties niet zoals verwacht`);
      const bestaand = new Set(na.categories.map((c) => c.id));
      const losseRegels = (await this.o.bron.alleRegels()).filter((r) => {
        const a = r.actions.find((x) => x.op === 'set' && x.field === 'category');
        return a && typeof a.value === 'string' && !bestaand.has(a.value);
      }).length;
      if (losseRegels > 0) fouten.push(`${losseRegels} regels wijzen naar een verdwenen categorie`);
      const totaal = (s: typeof na) =>
        new Map((s.budget?.maanden ?? []).map((m) => [m.maand, m.regels.reduce((n, r) => n + r.begroot, 0)]));
      const tVoor = totaal(voor);
      for (const [m, n] of totaal(na))
        if (m >= '2026-10' && tVoor.get(m) !== n) fouten.push(`begroting ${m} veranderd`);
      if (fouten.length > 0) {
        throw new HttpFout(
          502,
          `De omzetting is niet helemaal gelukt: ${fouten.slice(0, 5).join('; ')}. Zet het herstelpunt terug.`,
        );
      }
      return {
        groep: groep.id,
        stappen: plan.stappen.length,
        samengevoegd,
        regelsOmgezet: plan.stappen.filter((x) => x.soort === 'regel-omzetten').length,
      };
    });
  }

  /**
   * Wat een creditcard-export zou doen: Actual's eigen import draait als proef
   * (ontdubbelen, koppelen, regels). De app rekent hetzelfde na; wijkt dat af,
   * dan kan importeren hier niet.
   */
  kaartVoorbeeld(inhoud: string): Promise<KaartVoorbeeld> {
    return this.o.gegevens.serieel(async () => (await this.kaartPlan(inhoud)).voorbeeld);
  }

  private async kaartPlan(inhoud: string) {
    const { boek } = await this.verseStand();
    const rekening = boek.rekeningVanNaam(boek.indeling.kaart);
    if (!rekening || rekening.closed) {
      throw new HttpFout(400, 'Er is geen creditcardrekening in de indeling (Instellingen > Rekeningen indelen).');
    }
    const { regels, fouten } = leesKaartCsv(inhoud);
    const op = boek.snapshot.tx.filter((t) => t.account === rekening.id);
    const bekend = new Set(op.map((t) => t.imported_id).filter(Boolean));
    const data = regels.map((r) => r.datum).sort();
    const leeg: KaartVoorbeeld = {
      rekening: rekening.name,
      regels: regels.length,
      van: data[0] ?? null,
      tot: data.at(-1) ?? null,
      aanwezig: 0,
      nieuw: [],
      gekoppeld: [],
      fouten,
      sleutel: '',
    };
    if (fouten.length > 0) return { voorbeeld: leeg, rekening, regels, nieuw: [], gekoppeld: [] };

    // Wat er al staat (zelfde kenmerk) gaat niet naar Actual: dat zou lege velden van bestaande
    // boekingen aanvullen (categorie, mededeling). Zo laat een overlappende export alles ongemoeid.
    const teSturen = regels.filter((r) => !bekend.has(r.importedId));
    const boekingen = teSturen.map((r) => ({
      date: r.datum,
      amount: r.bedrag,
      imported_payee: r.naam,
      notes: r.mededelingen,
      imported_id: r.importedId,
    }));
    const proef =
      boekingen.length > 0
        ? await this.o.bron.importeer(rekening.id, boekingen, true)
        : { toegevoegd: [], gekoppeld: [], aanwezig: 0, fouten: [] };
    const gekoppeldId = new Map(proef.gekoppeld.map((g) => [g.importedId, g.id]));
    const nieuw: KaartRegel[] = teSturen.filter((r) => !gekoppeldId.has(r.importedId));
    const gekoppeld = teSturen.flatMap((r) => {
      const id = gekoppeldId.get(r.importedId);
      const t = id ? op.find((x) => x.id === id) : undefined;
      return t ? [{ r, t }] : [];
    });
    const verschil = [...proef.fouten];
    if (proef.toegevoegd.length !== nieuw.length || gekoppeld.length !== proef.gekoppeld.length) {
      verschil.push(
        `Actual zou ${proef.toegevoegd.length} nieuwe en ${proef.gekoppeld.length} gekoppelde boekingen maken, de app verwacht ${nieuw.length} en ${gekoppeld.length}. Importeer deze keer via Actual.`,
      );
    }
    const sleutel = createHash('sha256')
      .update(
        `${rekening.id}\n${inhoud}\n${nieuw.map((r) => r.importedId).join('|')}\n${gekoppeld.map((g) => g.t.id).join('|')}`,
      )
      .digest('hex')
      .slice(0, 16);
    const regel = (r: KaartRegel) => ({ datum: r.datum, naam: r.naam, bedrag: r.bedrag });
    const voorbeeld: KaartVoorbeeld = {
      ...leeg,
      aanwezig: regels.length - nieuw.length - gekoppeld.length,
      nieuw: [...nieuw].sort((a, b) => a.datum.localeCompare(b.datum)).map(regel),
      gekoppeld: gekoppeld.map(({ r, t }) => ({
        ...regel(r),
        bestaand: { datum: t.date, naam: maakRij(boek, t).naam, bedrag: t.amount },
      })),
      fouten: verschil,
      sleutel: verschil.length > 0 ? '' : sleutel,
    };
    return { voorbeeld, rekening, regels, nieuw, gekoppeld, boekingen };
  }

  /** De export importeren, precies zoals in het voorbeeld met deze sleutel. */
  kaartImporteren(inhoud: string, sleutel: string): Promise<KaartImportUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const plan = await this.kaartPlan(inhoud);
      if (plan.voorbeeld.fouten.length > 0) throw new HttpFout(400, plan.voorbeeld.fouten.join(' '));
      if (plan.voorbeeld.sleutel !== sleutel) {
        throw new HttpFout(409, 'De administratie is intussen veranderd. Bekijk het voorbeeld opnieuw.');
      }
      if (plan.nieuw.length === 0 && plan.gekoppeld.length === 0) {
        throw new HttpFout(400, 'Er valt niets te importeren: alles staat er al.');
      }
      const rekeningId = plan.rekening.id;
      const groep = this.o.log.noteer({
        omschrijving: `Creditcard-export geïmporteerd: ${meervoud(plan.nieuw.length, 'nieuwe boeking', 'nieuwe boekingen')}${plan.gekoppeld.length > 0 ? `, ${plan.gekoppeld.length} gekoppeld` : ''}`,
        wijzigingen: [],
        regel: null,
        kaartImport: {
          rekeningId,
          nieuw: plan.nieuw.map((r) => r.importedId),
          gekoppeld: plan.gekoppeld.map(({ r, t }) => ({
            id: t.id,
            importedId: r.importedId,
            voor: {
              id: t.id,
              imported_id: t.imported_id ?? null,
              imported_payee: t.imported_payee ?? null,
              notes: t.notes ?? null,
              category: t.category ?? null,
              payee: t.payee ?? null,
              cleared: t.cleared ?? false,
            },
          })),
        },
      });
      const uit = await this.o.bron.importeer(rekeningId, plan.boekingen ?? [], false);
      if (uit.fouten.length > 0) throw new HttpFout(502, `Actual meldde: ${uit.fouten.join(' ')}`);
      await this.o.gegevens.laad();
      const op = this.snapshot().tx.filter((t) => t.account === rekeningId);
      const nieuw = plan.nieuw.map((r) => op.filter((t) => t.imported_id === r.importedId));
      const gekoppeld = plan.gekoppeld.map(({ r, t }) =>
        op.find((x) => x.id === t.id && x.imported_id === r.importedId),
      );
      if (nieuw.some((l) => l.length !== 1) || gekoppeld.some((t) => !t)) {
        throw new HttpFout(
          502,
          'Actual heeft de import niet (helemaal) zo verwerkt als voorzien. Kijk in Recente wijzigingen.',
        );
      }
      const nieuwT = nieuw.map((l) => l[0] as (typeof op)[number]);
      this.o.log.bevestigKaart(groep.id, {
        nieuw: nieuwT.map((t) => ({
          id: t.id,
          importedId: t.imported_id ?? '',
          date: t.date,
          amount: t.amount,
          category: t.category ?? null,
          notes: t.notes ?? null,
        })),
        gekoppeld: gekoppeld.map((t) => velden(t as (typeof op)[number])),
      });
      return {
        groep: groep.id,
        toegevoegd: nieuwT.length,
        gekoppeld: gekoppeld.length,
        ingedeeld: nieuwT.filter((t) => t.category).length,
      };
    });
  }

  /** Haalt geïmporteerde boekingen weg en zet gekoppelde terug, alleen voor wat nog is zoals de import het achterliet. */
  private async draaiKaartImportTerug(k: KaartImport): Promise<TerugdraaiUitkomst> {
    if (!k.na) throw new HttpFout(409, 'Deze import is niet bevestigd; controleer hem in Actual.');
    const op = new Map(
      this.snapshot()
        .tx.filter((t) => t.account === k.rekeningId)
        .map((t) => [t.id, t]),
    );
    let terug = 0;
    let overgeslagen = 0;
    const weg: string[] = [];
    for (const n of k.na.nieuw) {
      const t = op.get(n.id);
      if (!t) continue;
      if (
        t.imported_id === n.importedId &&
        t.date === n.date &&
        t.amount === n.amount &&
        (t.category ?? null) === (n.category ?? null) &&
        (t.notes ?? null) === (n.notes ?? null)
      )
        weg.push(t.id);
      else overgeslagen++;
    }
    const herstel: BoekingVelden[] = [];
    for (const g of k.gekoppeld) {
      const t = op.get(g.id);
      const na = k.na.gekoppeld.find((x) => x.id === g.id);
      if (t && na && JSON.stringify(velden(t)) === JSON.stringify(na)) herstel.push(g.voor);
      else overgeslagen++;
    }
    for (const id of weg) await this.o.bron.verwijderBoeking(id);
    if (herstel.length > 0) await this.o.bron.zetVelden(herstel);
    await this.o.gegevens.laad();
    const na = this.snapshot().tx;
    if (weg.some((id) => na.some((t) => t.id === id)))
      throw new HttpFout(502, 'Actual heeft niet alle boekingen verwijderd.');
    for (const h of herstel) {
      const t = na.find((x) => x.id === h.id);
      if (!t || JSON.stringify(velden(t)) !== JSON.stringify(h)) {
        throw new HttpFout(502, 'Actual heeft een gekoppelde boeking niet teruggezet.');
      }
    }
    terug = weg.length + herstel.length;
    return { teruggedraaid: terug, overgeslagen, regelVerwijderd: false };
  }

  /** Alle regels in gewone woorden, met wat ze raken in de geladen stand (zonder opnieuw te lezen). */
  regels(boek: Boek): Promise<Regels> {
    return this.o.gegevens.serieel(async () => regelsOverzicht(boek, await this.o.bron.alleRegels()));
  }

  /** Wat een (aangepaste) regel zou raken in de geladen stand, zonder iets te wijzigen. */
  regelProef(boek: Boek, invoer: RegelProefInvoer): Promise<RegelProef> {
    return this.o.gegevens.serieel(async () => regelProef(boek, await this.o.bron.alleRegels(), invoer));
  }

  /**
   * De tekst of categorie van een bestaande regel aanpassen. Alleen de regel
   * verandert; bestaande transacties blijven zoals ze zijn.
   */
  wijzigRegel(id: string, invoer: RegelWijzigenInvoer): Promise<RegelWijzigingUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const voor = (await this.o.bron.alleRegels()).find((r) => r.id === id);
      if (!voor) throw new HttpFout(404, 'Deze regel bestaat niet (meer).');
      if (!bewerkbareVoorwaarde(voor)) throw new HttpFout(400, 'Deze regel heeft een vorm die je in Actual aanpast.');
      if (!boek.categorie(invoer.categorie)) throw new HttpFout(400, 'Onbekende categorie');
      if (invoer.op === 'matches' && !patroon(invoer.waarde)) throw new HttpFout(400, 'Dit patroon is ongeldig.');
      const na = proefRegel(voor, invoer);
      if (regelKern(na) === regelKern(voor)) throw new HttpFout(400, 'Er verandert niets.');
      const groep = this.o.log.noteer({
        omschrijving: `Regel aangepast: ${beschrijf(na)} naar ${boek.categorie(invoer.categorie)?.name ?? '?'}`,
        wijzigingen: [],
        regel: null,
        regelWijziging: { voor, na },
      });
      await this.o.bron.zetRegel(na);
      const gelezen = (await this.o.bron.alleRegels()).find((r) => r.id === id);
      if (!gelezen || regelKern(gelezen) !== regelKern(na)) {
        throw new HttpFout(502, 'Actual heeft de regel niet (goed) aangepast.');
      }
      return { groep: groep.id };
    });
  }

  /** Een regel uit Actual verwijderen; terugdraaien maakt haar opnieuw, met hetzelfde id. */
  verwijderRegelUitActual(id: string): Promise<RegelWijzigingUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const voor = (await this.o.bron.alleRegels()).find((r) => r.id === id);
      if (!voor) throw new HttpFout(404, 'Deze regel bestaat niet (meer).');
      // Alleen regels die een categorie zetten; een regel van een terugkerende post hoort bij die post.
      if (!regelCategorie(voor)) throw new HttpFout(400, 'Deze regel verwijder je in Actual.');
      const groep = this.o.log.noteer({
        omschrijving: `Regel verwijderd: ${beschrijf(voor)}`,
        wijzigingen: [],
        regel: null,
        regelWijziging: { voor, na: null },
      });
      await this.o.bron.verwijderRegel(id);
      if ((await this.o.bron.alleRegels()).some((r) => r.id === id)) {
        throw new HttpFout(502, 'Actual heeft de regel niet verwijderd.');
      }
      return { groep: groep.id };
    });
  }

  /** Zet de regel terug zoals ze was, maar alleen als ze nog precies is zoals wij haar achterlieten. */
  private async draaiRegelWijzigingTerug(w: { voor: RuweRegel; na: RuweRegel | null }): Promise<TerugdraaiUitkomst> {
    const alle = await this.o.bron.alleRegels();
    let id = w.voor.id;
    if (w.na === null) {
      // Staat er intussen al een regel met precies deze inhoud, dan maken we haar niet nog eens.
      if (alle.some((r) => regelKern({ ...r, id }) === regelKern(w.voor)))
        return { teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: false };
      id = await this.o.bron.herstelRegel(w.voor);
    } else {
      const nu = alle.find((r) => r.id === id);
      if (!nu || regelKern(nu) !== regelKern(w.na))
        return { teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: false };
      await this.o.bron.zetRegel(w.voor);
    }
    const gelezen = (await this.o.bron.alleRegels()).find((r) => r.id === id);
    if (!gelezen || regelKern(gelezen) !== regelKern({ ...w.voor, id })) {
      throw new HttpFout(502, 'Actual heeft de regel niet teruggezet.');
    }
    return { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false };
  }

  /** Wat een regel zou raken, zonder iets te wijzigen. */
  regelVoorbeeld(tekst: string, categorieId: string): Promise<RegelVoorbeeld> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const categorie = boek.categorie(categorieId);
      if (!categorie) throw new HttpFout(400, 'Onbekende categorie');
      return regelVoorbeeld(
        boek,
        tekst,
        categorieId,
        categorie.name,
        await this.o.bron.regels(),
        await this.o.bron.alleRegels(),
      );
    });
  }

  /** Een regel aanmaken voor nieuwe transacties, en eventueel meteen de bestaande indelen. */
  maakRegel(invoer: RegelMakenInvoer): Promise<RegelMakenUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const { boek } = await this.verseStand();
      const { tekst, categorie: categorieId, toepassen } = invoer;
      const categorie = boek.categorie(categorieId);
      if (!categorie) throw new HttpFout(400, 'Onbekende categorie');

      const bestaande = (await this.o.bron.regels()).find((r) => r.tekst.toLowerCase() === tekst.toLowerCase());
      if (bestaande && bestaande.categorie !== categorieId) {
        throw new HttpFout(
          409,
          `Er is al een regel voor "${tekst}" met een andere categorie. Pas die regel aan in Actual, of kies een andere tekst.`,
        );
      }

      const plan = planCategorisering(
        boek,
        selectieVoorRegel(boek, tekst, categorieId, toepassen).map((t) => t.id),
        categorieId,
      );
      const regelId = bestaande ? null : `regel-${randomUUID()}`;
      if (!regelId && plan.wijzigingen.length === 0) return { regelId: null, groep: null, ingedeeld: 0 };
      const groep = this.o.log.noteer({
        omschrijving: `Regel "${tekst}" naar ${categorie.name}${plan.wijzigingen.length > 0 ? `, ${meervoud(plan.wijzigingen.length, 'transactie', 'transacties')} ingedeeld` : ''}`,
        wijzigingen: plan.wijzigingen.map((w) => this.regelVoor(boek, w)),
        regel: regelId ? { id: regelId, tekst, categorie: categorie.name } : null,
      });
      if (regelId && (await this.o.bron.maakRegel(tekst, categorieId, regelId)) !== regelId) {
        throw new HttpFout(502, 'Actual heeft de regel niet met het afgesproken id gemaakt.');
      }
      const verwacht = plan.wijzigingen.map((w) => ({ id: w.t.id, categorie: w.na }));
      if (plan.wijzigingen.length > 0) {
        try {
          await this.o.bron.zetCategorieen(verwacht);
        } catch (fout) {
          // Alles of niets: een regel zonder de bijbehorende indeling laten we niet achter.
          if (regelId) await this.o.bron.verwijderRegel(regelId).catch(() => undefined);
          throw fout;
        }
      }
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(verwacht);
      if (mis.length > 0) {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'wijziging', 'wijzigingen')} niet verwerkt.`);
      }
      return { regelId, groep: groep.id, ingedeeld: plan.wijzigingen.length };
    });
  }

  /**
   * Draait een wijziging terug. Wat er intussen op een andere manier is
   * veranderd blijft zoals het nu is: we zetten nooit iets terug dat jij
   * daarna zelf hebt aangepast.
   */
  terugdraaien(groepId: string): Promise<TerugdraaiUitkomst> {
    return this.o.gegevens.serieel(async () => {
      const groep = this.o.log.groep(groepId);
      if (!groep) throw new HttpFout(404, 'Deze wijziging bestaat niet.');
      if (groep.teruggedraaid) throw new HttpFout(409, 'Deze wijziging is al teruggedraaid.');
      this.o.log.controleerSchrijfbaar();
      if (groep.rekening) {
        await this.o.gegevens.laad();
        const uitkomst = await this.draaiRekeningTerug(groep.rekening);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.budget) {
        await this.o.gegevens.laad();
        const uitkomst = await this.draaiBudgetTerug(groep.budget);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.schema) {
        await this.o.gegevens.laad();
        const uitkomst = await this.draaiSchemaTerug(groep.schema);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.categorie) {
        await this.o.gegevens.laad();
        const uitkomst = await this.draaiCategorieTerug(groep.categorie);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.categorieOmzetting) {
        throw new HttpFout(409, 'De categorie-omzetting draai je terug met het herstelpunt dat ervoor is gemaakt.');
      }
      if (groep.kaartImport) {
        await this.o.gegevens.laad();
        const uitkomst = await this.draaiKaartImportTerug(groep.kaartImport);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.regelWijziging) {
        const uitkomst = await this.draaiRegelWijzigingTerug(groep.regelWijziging);
        this.o.log.zetTeruggedraaid(groepId);
        return uitkomst;
      }
      if (groep.samenvoeging) {
        // Eerst de regels en de verborgen categorie; de transacties gaan hieronder zoals bij elke indeling.
        const nu = new Map((await this.o.bron.alleRegels()).map((r) => [r.id, r]));
        for (const r of groep.samenvoeging.regels) {
          const huidig = nu.get(r.na.id);
          if (huidig && JSON.stringify(huidig.actions) === JSON.stringify(r.na.actions))
            await this.o.bron.zetRegel(r.voor);
        }
        await this.o.bron.verbergCategorie(groep.samenvoeging.van, false);
      }
      await this.o.gegevens.laad();
      await this.verseStand();

      // Alleen terugzetten wat nog precies is wat wij schreven; wat jij daarna aanpaste blijft staan.
      const terug = groep.wijzigingen.filter((w) => this.waardeNa(w.transactie, w.veld) === w.na);
      let overgeslagen = groep.wijzigingen.length - terug.length;
      const categorieen = terug
        .filter((w) => w.veld !== 'notitie')
        .map((w) => ({ id: w.transactie, categorie: w.voor }));
      const notities = terug.filter((w) => w.veld === 'notitie').map((w) => ({ id: w.transactie, notitie: w.voor }));
      if (categorieen.length > 0) await this.o.bron.zetCategorieen(categorieen);
      if (notities.length > 0) await this.o.bron.zetNotities(notities);
      const verwacht = [...categorieen, ...notities];

      let regelVerwijderd = false;
      if (groep.regel) {
        const regelId = groep.regel.id;
        const regel = (await this.o.bron.regels()).find((r) => r.id === regelId);
        if (regel) {
          const boek = this.boekVan(this.snapshot(), amsterdamseDatum(this.o.nu()));
          if (regel.tekst === groep.regel.tekst && boek.categorie(regel.categorie)?.name === groep.regel.categorie) {
            await this.o.bron.verwijderRegel(regelId);
            regelVerwijderd = true;
          } else {
            overgeslagen++;
          }
        }
      }
      await this.o.gegevens.laad();
      const mis = this.nietVerwerkt(verwacht);
      if (mis.length > 0) {
        throw new HttpFout(502, `Actual heeft ${meervoud(mis.length, 'wijziging', 'wijzigingen')} niet teruggedraaid.`);
      }
      this.o.log.zetTeruggedraaid(groepId);
      return { teruggedraaid: terug.length, overgeslagen, regelVerwijderd };
    });
  }

  /** Problemen met het wijzigingslog; leeg als het leesbaar en te schrijven is. */
  logProblemen(): readonly string[] {
    try {
      this.o.log.controleerSchrijfbaar();
    } catch {
      // De oorzaak staat dan in de problemen van het log.
    }
    return this.o.log.problemen;
  }

  /** De laatste wijzigingen, de nieuwste eerst. */
  wijzigingen(limiet: number): Wijzigingen {
    return {
      groepen: this.o.log.recent(limiet).map((g) => ({
        id: g.id,
        tijd: g.tijd,
        omschrijving: g.rekening?.na.id.startsWith('nieuw:')
          ? `${g.omschrijving}: handmatige controle vereist`
          : g.omschrijving,
        aantal: g.kaartImport
          ? g.kaartImport.nieuw.length + g.kaartImport.gekoppeld.length
          : g.rekening || g.schema || g.regelWijziging || g.categorie
            ? 1
            : g.budget
              ? g.budget.bedragen.length
              : g.wijzigingen.length,
        regel: g.regel,
        teruggedraaid: g.teruggedraaid,
      })),
    };
  }
}
