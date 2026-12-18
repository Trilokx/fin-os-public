import { beforeEach, describe, expect, it } from 'vitest';
import type { ActualBron, CategorieWijziging, NotitieWijziging } from '../src/bron';
import { Boek } from '../src/domein/boek';
import type { RuweRegel } from '../src/domein/regelmodel';
import type { RegelInfo } from '../src/domein/regels';
import type { SchemaPlan } from '../src/domein/schemas';
import type { Snapshot } from '../src/domein/types';
import { HttpFout } from '../src/fout';
import { Gegevens } from '../src/gegevens';
import { Schrijver } from '../src/schrijven';
import { Wijzigingslog } from '../src/wijzigingslog';
import { boeking, overboeking, wereld } from './hulp';

const NU = new Date('2026-09-30T10:00:00Z');

/** Een bron met een eigen administratie in het geheugen, en knoppen om Actual te laten falen. */
class WereldBron implements ActualBron {
  async maakRekening(): Promise<string> {
    throw new Error('Niet gebruikt in deze test');
  }
  async wijzigRekening(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderRekening(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async voegBoeking(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderBoeking(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  aanroepen: string[] = [];
  regelLijst: RegelInfo[] = [];
  negeerSchrijven = false;
  faalSchrijven: Error | null = null;
  laadTeller = 0;
  private regelTeller = 0;

  constructor(public snapshot: Snapshot) {}

  async verbind() {}
  async laad() {
    this.laadTeller++;
    return structuredClone(this.snapshot);
  }
  async zetCategorie(id: string, categorie: string | null) {
    await this.zetCategorieen([{ id, categorie }]);
  }
  async zetCategorieen(wijzigingen: readonly CategorieWijziging[]) {
    this.aanroepen.push(`batch ${wijzigingen.length}`);
    if (this.faalSchrijven) throw this.faalSchrijven;
    if (this.negeerSchrijven) return;
    for (const w of wijzigingen) {
      const t = this.snapshot.tx.find((x) => x.id === w.id);
      if (!t) throw new Error('Transactie niet gevonden');
      t.category = w.categorie;
    }
  }
  async zetNotities(wijzigingen: readonly NotitieWijziging[]) {
    this.aanroepen.push(`notities ${wijzigingen.length}`);
    if (this.faalSchrijven) throw this.faalSchrijven;
    if (this.negeerSchrijven) return;
    for (const w of wijzigingen) {
      const t = this.snapshot.tx.find((x) => x.id === w.id);
      if (!t) throw new Error('Transactie niet gevonden');
      t.notes = w.notitie;
    }
  }
  async zetBudgetSoort() {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetBudgetBedragen() {
    throw new Error('Niet gebruikt in deze test');
  }
  async regels() {
    return structuredClone(this.regelLijst);
  }
  async maakRegel(tekst: string, categorieId: string, aangevraagdId?: string) {
    const id = aangevraagdId ?? `regel-${++this.regelTeller}`;
    this.aanroepen.push(`regel ${tekst}`);
    this.regelLijst.push({ id, tekst, categorie: categorieId });
    return id;
  }
  async verwijderRegel(id: string) {
    this.aanroepen.push(`verwijder ${id}`);
    this.regelLijst = this.regelLijst.filter((r) => r.id !== id);
  }
  async alleRegels() {
    return this.regelLijst.map((r) => ({
      id: r.id,
      stage: null,
      conditionsOp: 'and' as const,
      conditions: [{ field: 'imported_payee', op: 'contains', value: r.tekst }],
      actions: [{ op: 'set', field: 'category', value: r.categorie }],
    }));
  }
  async zetRegel(regel: RuweRegel) {
    this.aanroepen.push(`zet regel ${regel.id}`);
    const r = this.regelLijst.find((x) => x.id === regel.id);
    const actie = regel.actions.find((x) => x.field === 'category');
    if (r && typeof actie?.value === 'string') r.categorie = actie.value;
  }
  async herstelRegel(): Promise<string> {
    throw new Error('Niet gebruikt in deze test');
  }
  async importeer(): Promise<never> {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetVelden(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetCategorieenOm(): Promise<Record<string, string>> {
    throw new Error('Niet gebruikt in deze test');
  }
  async maakSchema(plan: SchemaPlan) {
    this.aanroepen.push(`schema ${plan.naam}`);
    if (this.faalSchrijven) throw this.faalSchrijven;
    if (this.negeerSchrijven) return plan.id;
    this.snapshot.schedules = [
      ...(this.snapshot.schedules ?? []),
      {
        id: plan.id,
        name: plan.naam,
        next_date: plan.datum.start,
        completed: false,
        posts_transaction: false,
        payee: plan.betalerId,
        account: plan.rekeningId,
        amount: plan.amount,
        amountOp: plan.amountOp,
        date: plan.datum,
      },
    ];
    return plan.id;
  }
  async verwijderSchema(id: string) {
    this.aanroepen.push(`verwijder schema ${id}`);
    if (this.negeerSchrijven) return;
    this.snapshot.schedules = (this.snapshot.schedules ?? []).filter((s) => s.id !== id);
  }
  async maakCategorie(naam: string, groep: { id: string } | { nieuw: string }) {
    this.aanroepen.push(`categorie ${naam}`);
    if (this.faalSchrijven) throw this.faalSchrijven;
    const groepId = 'id' in groep ? groep.id : `g-${naam}`;
    if (this.negeerSchrijven) return { categorieId: `c-${naam}`, groepId };
    if (!('id' in groep)) this.snapshot.groups.push({ id: groepId, name: groep.nieuw });
    this.snapshot.categories.push({ id: `c-${naam}`, name: naam, group_id: groepId, is_income: false, hidden: false });
    return { categorieId: `c-${naam}`, groepId };
  }
  async verbergCategorie(categorieId: string, verborgen: boolean) {
    this.aanroepen.push(`${verborgen ? 'verberg' : 'toon'} categorie ${categorieId}`);
    if (this.negeerSchrijven) return;
    this.snapshot.categories = this.snapshot.categories.map((c) =>
      c.id === categorieId ? { ...c, hidden: verborgen } : c,
    );
  }
  async verwijderCategorie(categorieId: string, groepId: string | null) {
    this.aanroepen.push(`verwijder categorie ${categorieId}${groepId ? ` en groep ${groepId}` : ''}`);
    if (this.negeerSchrijven) return;
    this.snapshot.categories = this.snapshot.categories.filter((c) => c.id !== categorieId);
    if (groepId) this.snapshot.groups = this.snapshot.groups.filter((g) => g.id !== groepId);
  }
}

/**
 * Drie keer Albert Heijn met een andere stand van zaken, een rekening buiten budget,
 * een overboeking en een gesplitste transactie.
 */
function maakWereld() {
  const nietIngedeeld = boeking('hoofd', '2026-09-10', -1_000, { imported_payee: 'ALBERT HEIJN 1234 AMSTERDAM NLD' });
  const andereCategorie = boeking('hoofd', '2026-09-11', -2_000, {
    imported_payee: 'ALBERT HEIJN 5678 ROTTERDAM',
    category: 'c-huur',
  });
  const alGoed = boeking('hoofd', '2026-09-12', -3_000, { imported_payee: 'Albert Heijn 1079', category: 'c-eten' });
  const pensioen = boeking('pensioen', '2026-09-13', 5_000, { imported_payee: 'ALBERT HEIJN aandelen' });
  const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-14', 500);
  const ouder = boeking('hoofd', '2026-09-15', -600, { is_parent: true, imported_payee: 'ALBERT HEIJN gesplitst' });
  const kindA = boeking('hoofd', '2026-09-15', -400, { parent_id: ouder.id, category: 'c-eten' });
  const kindB = boeking('hoofd', '2026-09-15', -200, { parent_id: ouder.id });
  const snapshot = wereld([nietIngedeeld, andereCategorie, alGoed, pensioen, uit, in_, ouder, kindA, kindB]);
  const bron = new WereldBron(snapshot);
  const gegevens = new Gegevens(bron, { nu: () => NU });
  const log = new Wijzigingslog(null, () => NU);
  const schrijver = new Schrijver({ bron, gegevens, log, nu: () => NU });
  return { bron, gegevens, log, schrijver, nietIngedeeld, andereCategorie, alGoed, pensioen, uit, ouder, kindB };
}

const categorieVan = (g: Gegevens, id: string) => g.huidig?.snapshot.tx.find((t) => t.id === id)?.category ?? null;

describe('Schrijver', () => {
  let w: ReturnType<typeof maakWereld>;
  beforeEach(async () => {
    w = maakWereld();
    await w.gegevens.ververs();
  });

  describe('eenmalig', () => {
    const notitieVan = (id: string) => w.gegevens.huidig?.snapshot.tx.find((t) => t.id === id)?.notes ?? null;
    /** Zet een notitie in "Actual", alsof de gebruiker het daar deed. */
    const zetInActual = (id: string, notes: string) => {
      const t = w.bron.snapshot.tx.find((x) => x.id === id);
      if (!t) throw new Error('Transactie ontbreekt');
      t.notes = notes;
    };

    it('zet het label achter de notitie, controleert dat het er staat, en legt het vast', async () => {
      const r = await w.schrijver.zetEenmalig({ ids: [w.nietIngedeeld.id], eenmalig: true });
      expect(r).toMatchObject({ aantal: 1, ongewijzigd: 0 });
      expect(notitieVan(w.nietIngedeeld.id)).toBe('#eenmalig');
      expect(w.bron.aanroepen).toEqual(['notities 1']);
      const groep = w.log.groep(r.groep ?? '');
      expect(groep?.omschrijving).toBe('Albert Heijn telt niet mee in gemiddelden');
      expect(groep?.wijzigingen).toEqual([
        {
          transactie: w.nietIngedeeld.id,
          veld: 'notitie',
          naam: 'Albert Heijn',
          datum: '2026-09-10',
          bedrag: -1_000,
          voor: null,
          na: '#eenmalig',
        },
      ]);
    });

    it('bewaart een bestaande notitie, en haalt alleen het label weer weg', async () => {
      zetInActual(w.alGoed.id, 'Verjaardag');
      await w.gegevens.ververs();
      await w.schrijver.zetEenmalig({ ids: [w.alGoed.id, w.andereCategorie.id], eenmalig: true });
      expect(notitieVan(w.alGoed.id)).toBe('Verjaardag #eenmalig');
      const weg = await w.schrijver.zetEenmalig({ ids: [w.alGoed.id, w.nietIngedeeld.id], eenmalig: false });
      expect(weg).toMatchObject({ aantal: 1, ongewijzigd: 1 });
      expect(notitieVan(w.alGoed.id)).toBe('Verjaardag');
      expect(w.log.groep(weg.groep ?? '')?.omschrijving).toBe('Albert Heijn telt weer mee in gemiddelden');
    });

    it('weigert het geheel als één transactie niet kan, en schrijft dan niets', async () => {
      const weiger = async (ids: string[], status: number, tekst: RegExp) => {
        const fout = await w.schrijver.zetEenmalig({ ids, eenmalig: true }).catch((e: unknown) => e);
        expect(fout).toBeInstanceOf(HttpFout);
        expect(fout).toMatchObject({ status });
        expect((fout as HttpFout).message).toMatch(tekst);
      };
      await weiger([w.nietIngedeeld.id, w.uit.id], 409, /nooit mee in gemiddelden/);
      await weiger([w.pensioen.id], 409, /buiten budget/);
      await weiger([w.ouder.id], 409, /gesplitste transactie/);
      await weiger(['bestaat-niet'], 404, /bestaat niet/);
      expect(w.bron.aanroepen).toEqual([]);
      expect(notitieVan(w.nietIngedeeld.id)).toBeNull();
    });

    it('meldt het als Actual de notitie niet opslaat', async () => {
      w.bron.negeerSchrijven = true;
      const fout = await w.schrijver
        .zetEenmalig({ ids: [w.nietIngedeeld.id], eenmalig: true })
        .catch((e: unknown) => e);
      expect(fout).toMatchObject({ status: 502 });
      // De poging staat wel in het log, zodat ze te controleren is.
      expect(w.log.recent(10)).toHaveLength(1);
    });

    it('draait terug naar de exacte oude notitie, maar niet over een latere wijziging heen', async () => {
      zetInActual(w.alGoed.id, '  Cadeau  ');
      await w.gegevens.ververs();
      const r = await w.schrijver.zetEenmalig({ ids: [w.alGoed.id, w.nietIngedeeld.id], eenmalig: true });
      // Later zet je in Actual zelf een andere notitie op één van de twee.
      zetInActual(w.nietIngedeeld.id, 'Zelf aangepast');
      await w.gegevens.ververs();
      const terug = await w.schrijver.terugdraaien(r.groep ?? '');
      expect(terug).toEqual({ teruggedraaid: 1, overgeslagen: 1, regelVerwijderd: false });
      expect(notitieVan(w.alGoed.id)).toBe('  Cadeau  ');
      expect(notitieVan(w.nietIngedeeld.id)).toBe('Zelf aangepast');
    });

    it('draait categorieën en notities uit verschillende wijzigingen elk correct terug', async () => {
      const cat = await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      const een = await w.schrijver.zetEenmalig({ ids: [w.nietIngedeeld.id], eenmalig: true });
      await w.schrijver.terugdraaien(een.groep ?? '');
      expect(notitieVan(w.nietIngedeeld.id)).toBeNull();
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBe('c-eten');
      await w.schrijver.terugdraaien(cat.groep ?? '');
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
    });
  });

  describe('categoriseer', () => {
    it('zet de categorie in Actual, controleert dat ze er staat, en legt het vast', async () => {
      const r = await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      expect(r).toMatchObject({ aantal: 1, ongewijzigd: 0 });
      expect(r.groep).toMatch(/^w-/);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBe('c-eten');
      expect(w.bron.aanroepen).toEqual(['batch 1']);
      const groep = w.log.groep(r.groep ?? '');
      expect(groep?.omschrijving).toBe('Albert Heijn naar Boodschappen');
      expect(groep?.wijzigingen).toEqual([
        {
          transactie: w.nietIngedeeld.id,
          naam: 'Albert Heijn',
          datum: '2026-09-10',
          bedrag: -1_000,
          voor: null,
          na: 'c-eten',
        },
      ]);
    });

    it('deelt meerdere transacties in één keer in, in één batch en één wijziging', async () => {
      const r = await w.schrijver.categoriseer([w.nietIngedeeld.id, w.andereCategorie.id], 'c-eten');
      expect(r.aantal).toBe(2);
      expect(w.bron.aanroepen).toEqual(['batch 2']);
      expect(w.log.groep(r.groep ?? '')?.omschrijving).toBe('2 transacties naar Boodschappen');
      expect(w.log.recent(10)).toHaveLength(1);
    });

    it('raakt wat de categorie al heeft niet aan en meldt dat', async () => {
      const alles = await w.schrijver.categoriseer([w.alGoed.id], 'c-eten');
      expect(alles).toEqual({ groep: null, aantal: 0, ongewijzigd: 1 });
      expect(w.bron.aanroepen).toEqual([]);
      const gemengd = await w.schrijver.categoriseer([w.alGoed.id, w.nietIngedeeld.id], 'c-eten');
      expect(gemengd).toMatchObject({ aantal: 1, ongewijzigd: 1 });
      expect(w.bron.aanroepen).toEqual(['batch 1']);
    });

    it('haalt een categorie weg met null', async () => {
      const r = await w.schrijver.categoriseer([w.alGoed.id], null);
      expect(r.aantal).toBe(1);
      expect(categorieVan(w.gegevens, w.alGoed.id)).toBeNull();
      expect(w.log.groep(r.groep ?? '')?.omschrijving).toBe('Albert Heijn zonder categorie');
    });

    it('weigert wat geen categorie kan krijgen, met de reden, en schrijft dan niets', async () => {
      const weiger = async (ids: string[], status: number, tekst: RegExp, categorie: string | null = 'c-eten') => {
        const fout = await w.schrijver.categoriseer(ids, categorie).catch((e: unknown) => e);
        expect(fout).toBeInstanceOf(HttpFout);
        expect(fout).toMatchObject({ status });
        expect((fout as HttpFout).message).toMatch(tekst);
      };
      await weiger([w.uit.id], 409, /overboeking tussen eigen rekeningen/);
      await weiger([w.pensioen.id], 409, /buiten budget/);
      await weiger([w.ouder.id], 409, /gesplitste transactie/);
      await weiger(['bestaat-niet'], 404, /bestaat niet/);
      await weiger([w.nietIngedeeld.id], 400, /Onbekende categorie/, 'c-onbekend');
      // Eén slechte tussen goede: het geheel wordt geweigerd, niet de helft geschreven.
      await weiger([w.nietIngedeeld.id, w.uit.id], 409, /overboeking/);
      expect(w.bron.aanroepen).toEqual([]);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
      expect(w.log.recent(10)).toEqual([]);
    });

    it('kan een onderdeel van een splitsing wel indelen', async () => {
      const r = await w.schrijver.categoriseer([w.kindB.id], 'c-eten');
      expect(r.aantal).toBe(1);
      expect(categorieVan(w.gegevens, w.kindB.id)).toBe('c-eten');
    });

    it('houdt de poging traceerbaar als Actual de wijziging niet uitvoert', async () => {
      w.bron.faalSchrijven = new Error('Actual is stuk');
      await expect(w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten')).rejects.toThrow('Actual is stuk');
      expect(w.log.recent(10)).toHaveLength(1);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
    });

    it('controleert na het schrijven dat het er echt staat, en zegt het anders eerlijk', async () => {
      w.bron.negeerSchrijven = true;
      const fout = await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten').catch((e: unknown) => e);
      expect(fout).toMatchObject({ status: 502 });
      expect((fout as HttpFout).message).toBe('Actual heeft 1 wijziging niet verwerkt.');
      expect(w.log.recent(10)).toHaveLength(1);
    });

    it('laat twee wijzigingen na elkaar lopen, ook als ze tegelijk binnenkomen', async () => {
      const [eerste, tweede] = await Promise.all([
        w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten'),
        w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-huur'),
      ]);
      expect(eerste.aantal + tweede.aantal).toBe(2);
      // De tweede zag het resultaat van de eerste: "voor" is de categorie die de eerste zette.
      expect(w.log.groep(tweede.groep ?? '')?.wijzigingen[0]).toMatchObject({ voor: 'c-eten', na: 'c-huur' });
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBe('c-huur');
    });

    it('leest eerst opnieuw uit Actual als de stand verouderd is, zodat een wijziging van jou niet verloren gaat', async () => {
      let nu = NU;
      const gegevens = new Gegevens(w.bron, { nu: () => nu });
      await gegevens.ververs();
      const schrijver = new Schrijver({ bron: w.bron, gegevens, log: w.log, nu: () => nu });
      // Buiten de app om, in Actual zelf, krijgt de transactie een categorie.
      const t = w.bron.snapshot.tx.find((x) => x.id === w.nietIngedeeld.id);
      if (t) t.category = 'c-huur';
      const geladen = w.bron.laadTeller;
      nu = new Date(NU.getTime() + 31_000);
      const r = await schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      // De schrijver zag de wijziging van jou, en legt vast wat er echt stond.
      expect(w.log.groep(r.groep ?? '')?.wijzigingen[0]).toMatchObject({ voor: 'c-huur', na: 'c-eten' });
      // Eén keer vooraf omdat de stand oud was, één keer na het schrijven om te controleren.
      expect(w.bron.laadTeller - geladen).toBe(2);
    });

    it('leest niet extra in als de stand vers genoeg is', async () => {
      const geladen = w.bron.laadTeller;
      await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      expect(w.bron.laadTeller - geladen).toBe(1);
    });

    it('leest zelf in als er nog niets geladen was', async () => {
      const leeg = maakWereld();
      await leeg.schrijver.categoriseer([leeg.nietIngedeeld.id], 'c-eten');
      expect(categorieVan(leeg.gegevens, leeg.nietIngedeeld.id)).toBe('c-eten');
    });
  });

  describe('categorieën samenvoegen', () => {
    const verborgen = (id: string) => w.gegevens.huidig?.snapshot.categories.find((c) => c.id === id)?.hidden;

    it('telt wat eraan hangt, verplaatst transacties en regels, verbergt de oude, en draait alles terug', async () => {
      w.bron.regelLijst.push({ id: 'r-woon', tekst: 'woonstad', categorie: 'c-huur' });
      expect(await w.schrijver.categorieGebruik('c-huur')).toMatchObject({ naam: 'Huur', transacties: 1, regels: 1 });
      const u = await w.schrijver.voegCategorieSamen('c-huur', 'c-eten');
      expect(u).toMatchObject({ transacties: 1, regels: 1 });
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-eten');
      expect(w.bron.regelLijst.find((r) => r.id === 'r-woon')?.categorie).toBe('c-eten');
      expect(verborgen('c-huur')).toBe(true);
      expect(w.log.groep(u.groep)?.omschrijving).toBe('"Huur" samengevoegd met "Boodschappen"');

      const terug = await w.schrijver.terugdraaien(u.groep);
      expect(terug.teruggedraaid).toBe(1);
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-huur');
      expect(w.bron.regelLijst.find((r) => r.id === 'r-woon')?.categorie).toBe('c-huur');
      expect(verborgen('c-huur')).toBe(false);
    });

    it('weigert dezelfde categorie, en inkomsten samen met uitgaven, zonder iets te schrijven', async () => {
      await expect(w.schrijver.voegCategorieSamen('c-eten', 'c-eten')).rejects.toThrow(/andere categorie/);
      await expect(w.schrijver.voegCategorieSamen('c-salaris', 'c-eten')).rejects.toThrow(/dezelfde soort/);
      expect(w.bron.aanroepen).toEqual([]);
      expect(w.log.recent(10)).toEqual([]);
    });
  });

  describe('telt niet mee', () => {
    const notitieVan = (id: string) => w.gegevens.huidig?.snapshot.tx.find((t) => t.id === id)?.notes ?? null;

    it('zet het label in de notitie, haalt de transactie uit inkomsten en uitgaven, en draait dat terug', async () => {
      const r = await w.schrijver.zetMeetellen({ ids: [w.alGoed.id], meetellen: false });
      expect(r).toMatchObject({ aantal: 1, ongewijzigd: 0 });
      expect(notitieVan(w.alGoed.id)).toBe('#nietmeetellen');
      const t = w.gegevens.huidig?.snapshot.tx.find((x) => x.id === w.alGoed.id);
      const boek = new Boek(w.gegevens.huidig?.snapshot as never, '2026-09-30');
      expect(boek.soort(t as never)).toBe('intern');
      // Nog een keer is niets nieuws.
      expect(await w.schrijver.zetMeetellen({ ids: [w.alGoed.id], meetellen: false })).toMatchObject({ groep: null });
      await w.schrijver.terugdraaien(r.groep ?? '');
      expect(notitieVan(w.alGoed.id)).toBeNull();
    });

    it('weigert een overboeking: die telt al niet mee', async () => {
      await expect(w.schrijver.zetMeetellen({ ids: [w.uit.id], meetellen: false })).rejects.toThrow(/telt al niet mee/);
    });
  });

  describe('categorie toevoegen', () => {
    const categorieen = () => w.gegevens.huidig?.snapshot.categories ?? [];

    it('maakt een categorie in een nieuwe groep, controleert haar, en draait beide terug', async () => {
      const r = await w.schrijver.maakCategorie('Verzekeringen', 'Verzekeringen');
      expect(r).toMatchObject({ naam: 'Verzekeringen', groepNaam: 'Verzekeringen', groepNieuw: true });
      expect(categorieen().some((c) => c.id === r.id && c.name === 'Verzekeringen')).toBe(true);
      expect(w.log.groep(r.groep)?.categorie).toEqual({
        naam: 'Verzekeringen',
        groep: 'Verzekeringen',
        groepNieuw: true,
      });
      expect(await w.schrijver.terugdraaien(r.groep)).toEqual({
        teruggedraaid: 1,
        overgeslagen: 0,
        regelVerwijderd: false,
      });
      expect(w.bron.aanroepen).toEqual([
        'categorie Verzekeringen',
        `verwijder categorie ${r.id} en groep g-Verzekeringen`,
      ]);
      expect(categorieen().some((c) => c.name === 'Verzekeringen')).toBe(false);
    });

    it('voegt toe aan een bestaande groep (hoofdletters maken niet uit) en laat die groep bij terugdraaien staan', async () => {
      const r = await w.schrijver.maakCategorie('Verzekering', 'vast');
      expect(r).toMatchObject({ groepNaam: 'Vast', groepNieuw: false });
      await w.schrijver.terugdraaien(r.groep);
      expect(w.bron.aanroepen.at(-1)).toBe(`verwijder categorie ${r.id}`);
      expect(w.gegevens.huidig?.snapshot.groups.some((g) => g.name === 'Vast')).toBe(true);
    });

    it('weigert een bestaande naam en een inkomensgroep, zonder iets te schrijven of te loggen', async () => {
      await expect(w.schrijver.maakCategorie('boodschappen', 'Vast')).rejects.toThrow(
        'Er is al een categorie "Boodschappen".',
      );
      await expect(w.schrijver.maakCategorie('Bonus', 'Inkomen')).rejects.toThrow(/groep voor inkomsten/);
      expect(w.bron.aanroepen).toEqual([]);
      expect(w.log.recent(10)).toEqual([]);
    });

    it('meldt het als Actual de categorie niet maakte', async () => {
      w.bron.negeerSchrijven = true;
      await expect(w.schrijver.maakCategorie('Verzekeringen', 'Verzekeringen')).rejects.toThrow(
        'Actual heeft de categorie niet (goed) gemaakt.',
      );
    });

    it('haalt een categorie waarop intussen transacties staan niet weg', async () => {
      const r = await w.schrijver.maakCategorie('Verzekeringen', 'Verzekeringen');
      await w.schrijver.categoriseer([w.nietIngedeeld.id], r.id);
      await expect(w.schrijver.terugdraaien(r.groep)).rejects.toThrow(/staan intussen transacties/);
      expect(categorieen().some((c) => c.id === r.id)).toBe(true);
    });
  });

  describe('terugdraaien', () => {
    it('herstelt een verdwenen transactie niet wanneer de gelogde categorie null is', async () => {
      const r = await w.schrijver.categoriseer([w.andereCategorie.id], null);
      w.bron.snapshot.tx = w.bron.snapshot.tx.filter((t) => t.id !== w.andereCategorie.id);
      expect(await w.schrijver.terugdraaien(r.groep ?? '')).toEqual({
        teruggedraaid: 0,
        overgeslagen: 1,
        regelVerwijderd: false,
      });
      expect(w.bron.snapshot.tx.some((t) => t.id === w.andereCategorie.id)).toBe(false);
    });

    it('bewaart een geslaagde categorie-write bij read-failure en kan die daarna terugdraaien', async () => {
      const laad = w.bron.laad.bind(w.bron);
      w.bron.laad = async () => {
        throw new Error('Read na schrijven mislukt');
      };
      await expect(w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten')).rejects.toThrow(
        'Read na schrijven mislukt',
      );
      const poging = w.log.recent(1)[0];
      if (!poging) throw new Error('Poging ontbreekt');
      expect(poging.wijzigingen[0]?.transactie).toBe(w.nietIngedeeld.id);
      w.bron.laad = laad;
      expect((await w.schrijver.terugdraaien(poging.id)).teruggedraaid).toBe(1);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
    });
    it('zet de categorie terug en legt vast dat het gebeurd is', async () => {
      const r = await w.schrijver.categoriseer([w.nietIngedeeld.id, w.andereCategorie.id], 'c-eten');
      const t = await w.schrijver.terugdraaien(r.groep ?? '');
      expect(t).toEqual({ teruggedraaid: 2, overgeslagen: 0, regelVerwijderd: false });
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-huur');
      expect(w.log.groep(r.groep ?? '')?.teruggedraaid).not.toBeNull();
    });

    it('draait niet twee keer terug', async () => {
      const r = await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      await w.schrijver.terugdraaien(r.groep ?? '');
      await expect(w.schrijver.terugdraaien(r.groep ?? '')).rejects.toMatchObject({ status: 409 });
    });

    it('kent geen wijziging die niet bestaat', async () => {
      await expect(w.schrijver.terugdraaien('w-bestaatniet')).rejects.toMatchObject({ status: 404 });
    });

    it('zet niets terug dat je daarna zelf hebt aangepast', async () => {
      const eerste = await w.schrijver.categoriseer([w.andereCategorie.id, w.alGoed.id], null);
      expect(eerste.aantal).toBe(2);
      // Daarna krijgt een van de twee op een andere manier opnieuw een categorie.
      await w.schrijver.categoriseer([w.andereCategorie.id], 'c-eten');
      const t = await w.schrijver.terugdraaien(eerste.groep ?? '');
      expect(t).toMatchObject({ teruggedraaid: 1, overgeslagen: 1 });
      expect(categorieVan(w.gegevens, w.alGoed.id)).toBe('c-eten');
      // Wat je daarna zelf koos blijft staan.
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-eten');
    });

    it('meldt het als Actual het terugdraaien niet uitvoert, en laat de wijziging dan open staan', async () => {
      const r = await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      w.bron.negeerSchrijven = true;
      await expect(w.schrijver.terugdraaien(r.groep ?? '')).rejects.toMatchObject({ status: 502 });
      expect(w.log.groep(r.groep ?? '')?.teruggedraaid).toBeNull();
    });
  });

  describe('regels', () => {
    it('behoudt een regel die later een andere tekst of categorie kreeg', async () => {
      const gemaakt = await w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'geen' });
      const regel = w.bron.regelLijst.find((r) => r.id === gemaakt.regelId);
      if (!regel) throw new Error('Regel ontbreekt');
      regel.categorie = 'c-huur';
      const uitkomst = await w.schrijver.terugdraaien(gemaakt.groep ?? '');
      expect(uitkomst).toEqual({ teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: false });
      expect(w.bron.regelLijst.find((r) => r.id === gemaakt.regelId)?.categorie).toBe('c-huur');
    });
    it('laat zien wat een regel zou raken, zonder iets te wijzigen', async () => {
      const v = await w.schrijver.regelVoorbeeld('albert heijn', 'c-eten');
      expect(v).toMatchObject({
        tekst: 'albert heijn',
        categorie: 'Boodschappen',
        // De drie winkels op rekeningen binnen budget; wat op pensioen (buiten budget) staat wordt overgeslagen.
        totaal: 3,
        zonderCategorie: 1,
        anders: 1,
        gelijk: 1,
        overgeslagen: 1,
        bestaandeRegel: null,
      });
      expect(v.voorbeelden.map((r) => r.id)).toEqual([w.alGoed.id, w.andereCategorie.id, w.nietIngedeeld.id]);
      expect(w.bron.aanroepen).toEqual([]);
    });

    it('zoekt zonder letterverschil, net als Actual', async () => {
      expect((await w.schrijver.regelVoorbeeld('ALBERT HEIJN', 'c-eten')).totaal).toBe(3);
      expect((await w.schrijver.regelVoorbeeld('heijn 1079', 'c-eten')).totaal).toBe(1);
    });

    it('meldt een bestaande regel met dezelfde tekst', async () => {
      w.bron.regelLijst.push({ id: 'regel-x', tekst: 'Albert Heijn', categorie: 'c-huur' });
      const v = await w.schrijver.regelVoorbeeld('albert heijn', 'c-eten');
      expect(v.bestaandeRegel).toEqual({ id: 'regel-x', categorie: 'c-huur' });
    });

    it('maakt een regel en deelt alleen in wat nog geen categorie heeft', async () => {
      const r = await w.schrijver.maakRegel({
        tekst: 'albert heijn',
        categorie: 'c-eten',
        toepassen: 'zonder-categorie',
      });
      expect(r).toMatchObject({ regelId: expect.stringMatching(/^regel-/), ingedeeld: 1 });
      expect(w.bron.regelLijst).toEqual([{ id: r.regelId, tekst: 'albert heijn', categorie: 'c-eten' }]);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBe('c-eten');
      // Wat je zelf hebt ingedeeld blijft staan.
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-huur');
      const groep = w.log.groep(r.groep ?? '');
      expect(groep?.regel).toEqual({ id: r.regelId, tekst: 'albert heijn', categorie: 'Boodschappen' });
      expect(groep?.omschrijving).toBe('Regel "albert heijn" naar Boodschappen, 1 transactie ingedeeld');
    });

    it('kan ook wat al een andere categorie heeft overschrijven, als je dat vraagt', async () => {
      const r = await w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'alles' });
      expect(r.ingedeeld).toBe(2);
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-eten');
    });

    it('maakt alleen de regel als je geen bestaande transacties wilt aanpassen', async () => {
      const r = await w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'geen' });
      expect(r).toMatchObject({ regelId: expect.stringMatching(/^regel-/), ingedeeld: 0 });
      expect(w.bron.aanroepen).toEqual(['regel albert heijn']);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
    });

    it('maakt geen dubbele regel, maar deelt wel in', async () => {
      w.bron.regelLijst.push({ id: 'regel-x', tekst: 'ALBERT HEIJN', categorie: 'c-eten' });
      const r = await w.schrijver.maakRegel({
        tekst: 'albert heijn',
        categorie: 'c-eten',
        toepassen: 'zonder-categorie',
      });
      expect(r).toMatchObject({ regelId: null, ingedeeld: 1 });
      expect(w.bron.regelLijst).toHaveLength(1);
    });

    it('doet niets als de regel er al is en er niets in te delen valt', async () => {
      w.bron.regelLijst.push({ id: 'regel-x', tekst: 'albert heijn 1079', categorie: 'c-eten' });
      const r = await w.schrijver.maakRegel({
        tekst: 'albert heijn 1079',
        categorie: 'c-eten',
        toepassen: 'zonder-categorie',
      });
      expect(r).toEqual({ regelId: null, groep: null, ingedeeld: 0 });
      expect(w.log.recent(10)).toEqual([]);
    });

    it('weigert een regel voor een tekst waar al een regel met een andere categorie voor is', async () => {
      w.bron.regelLijst.push({ id: 'regel-x', tekst: 'albert heijn', categorie: 'c-huur' });
      await expect(
        w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'geen' }),
      ).rejects.toMatchObject({ status: 409 });
      expect(w.bron.regelLijst).toHaveLength(1);
    });

    it('weigert een onbekende categorie', async () => {
      await expect(
        w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-onbekend', toepassen: 'geen' }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(w.schrijver.regelVoorbeeld('albert heijn', 'c-onbekend')).rejects.toMatchObject({ status: 400 });
    });

    it('laat geen regel achter zonder de bijbehorende indeling als het indelen mislukt', async () => {
      w.bron.faalSchrijven = new Error('Actual is stuk');
      await expect(
        w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'zonder-categorie' }),
      ).rejects.toThrow('Actual is stuk');
      expect(w.bron.regelLijst).toEqual([]);
      expect(w.log.recent(10)).toHaveLength(1);
    });

    it('draait een regel met zijn indeling in één keer terug', async () => {
      const r = await w.schrijver.maakRegel({ tekst: 'albert heijn', categorie: 'c-eten', toepassen: 'alles' });
      const t = await w.schrijver.terugdraaien(r.groep ?? '');
      expect(t).toEqual({ teruggedraaid: 2, overgeslagen: 0, regelVerwijderd: true });
      expect(w.bron.regelLijst).toEqual([]);
      expect(categorieVan(w.gegevens, w.nietIngedeeld.id)).toBeNull();
      expect(categorieVan(w.gegevens, w.andereCategorie.id)).toBe('c-huur');
    });

    it('draait ook een regel terug waarvan de indeling intussen veranderd is', async () => {
      const r = await w.schrijver.maakRegel({
        tekst: 'albert heijn',
        categorie: 'c-eten',
        toepassen: 'zonder-categorie',
      });
      await w.schrijver.categoriseer([w.nietIngedeeld.id], 'c-huur');
      const t = await w.schrijver.terugdraaien(r.groep ?? '');
      expect(t).toEqual({ teruggedraaid: 0, overgeslagen: 1, regelVerwijderd: true });
      expect(w.bron.regelLijst).toEqual([]);
    });
  });

  describe('wijzigingen', () => {
    it('toont de laatste wijzigingen, de nieuwste eerst, ook wat teruggedraaid is', async () => {
      let tijd = NU.getTime();
      const klok = () => {
        tijd += 1_000;
        return new Date(tijd);
      };
      const log = new Wijzigingslog(null, klok);
      const schrijver = new Schrijver({ bron: w.bron, gegevens: w.gegevens, log, nu: () => NU });
      const a = await schrijver.categoriseer([w.nietIngedeeld.id], 'c-eten');
      await schrijver.categoriseer([w.alGoed.id], null);
      await schrijver.terugdraaien(a.groep ?? '');
      const lijst = schrijver.wijzigingen(10).groepen;
      expect(lijst.map((g) => g.omschrijving)).toEqual([
        'Albert Heijn zonder categorie',
        'Albert Heijn naar Boodschappen',
      ]);
      expect(lijst[1]?.teruggedraaid).not.toBeNull();
      expect(lijst[0]?.teruggedraaid).toBeNull();
      expect(schrijver.wijzigingen(1).groepen).toHaveLength(1);
    });
  });
});
