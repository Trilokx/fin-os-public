import {
  BudgetSchema,
  BudgetToepassenUitkomstSchema,
  BudgetVoorstelSchema,
  CategorieMakenUitkomstSchema,
  CategorieOmzettingSchema,
  CategoriseerUitkomstSchema,
  DashboardSchema,
  DoelenSchema,
  GezondheidSchema,
  GezondSchema,
  IndelingSchema,
  InzichtSchema,
  KaartImportUitkomstSchema,
  KaartVoorbeeldSchema,
  KasstroomSchema,
  NakijkenSchema,
  OptiesSchema,
  RapportSchema,
  RapportWeergavenSchema,
  RegelMakenUitkomstSchema,
  RegelProefSchema,
  type Regels,
  RegelsSchema,
  RegelVoorbeeldSchema,
  RegelWijzigingUitkomstSchema,
  RekeningDetailSchema,
  RekeningenSchema,
  SchemaMakenUitkomstSchema,
  TerugdraaiUitkomstSchema,
  TerugkerendSchema,
  TransactieLijstSchema,
  TransactieSchema,
  WijzigingenSchema,
} from '@finos/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bouwApp } from '../src/app';
import { FixtureBron, fixtureDoelen, fixtureOmgeving } from '../src/bron/fixture';
import { BudgetConcept } from '../src/budgetconcept';
import type { Context } from '../src/context';
import { DoelenOpslag } from '../src/doelenopslag';
import { Gegevens } from '../src/gegevens';
import { IndelingOpslag } from '../src/indelingopslag';
import { TerugkerendOordelen } from '../src/oordelen';
import { Schrijver } from '../src/schrijven';
import { RapportWeergaven } from '../src/weergaven';
import { Wijzigingslog } from '../src/wijzigingslog';
import { VANDAAG } from './hulp';

const NU = new Date('2026-09-30T10:00:00Z');
const ORIGIN = 'https://localhost:5010';

describe('app', () => {
  let app: FastifyInstance;
  let gegevens: Gegevens;

  beforeEach(async () => {
    const bron = new FixtureBron({ vandaag: VANDAAG });
    const indeling = new IndelingOpslag(null);
    gegevens = new Gegevens(bron, { nu: () => NU });
    const ctx: Context = {
      gegevens,
      schrijver: new Schrijver({
        bron,
        gegevens,
        log: new Wijzigingslog(null, () => NU),
        nu: () => NU,
        indeling: (snapshot) => indeling.voor(snapshot),
      }),
      weergaven: new RapportWeergaven(null, () => NU),
      budgetConcept: new BudgetConcept(null),
      oordelen: new TerugkerendOordelen(null),
      doelen: new DoelenOpslag(null),
      indeling,
      doelenStart: fixtureDoelen,
      nu: () => NU,
      omgeving: fixtureOmgeving,
      toegestaneOrigin: ORIGIN,
      configDir: '/bestaat-niet',
      auditDir: '/bestaat-niet',
    };
    app = await bouwApp(ctx);
  });
  afterEach(() => app.close());

  const geladen = () => gegevens.ververs();
  const post = (url: string, payload: unknown, headers: Record<string, string> = { origin: ORIGIN }) =>
    app.inject({ method: 'POST', url, payload: payload as object, headers });

  describe('voordat er gegevens zijn', () => {
    it('meldt 503 op /api/gezond en /api/dashboard', async () => {
      const g = await app.inject('/api/gezond');
      expect(g.statusCode).toBe(503);
      expect(g.json()).toEqual({ ok: false, fout: null, geladen: null });
      const d = await app.inject('/api/dashboard');
      expect(d.statusCode).toBe(503);
      expect(d.json()).toEqual({ fout: 'Nog aan het laden' });
    });

    it('meldt 503 op alle schermen die de administratie nodig hebben', async () => {
      for (const url of [
        '/api/rekeningen',
        '/api/rekeningen/x',
        '/api/transacties',
        '/api/transacties/x',
        '/api/opties',
        '/api/kasstroom',
        '/api/rapport',
        '/api/budget',
        '/api/terugkerend',
        '/api/doelen',
        '/api/gezondheid',
        '/api/regels',
        '/api/indeling',
        '/api/nakijken',
        '/api/inzicht',
      ]) {
        const r = await app.inject(url);
        expect(r.statusCode, url).toBe(503);
        expect(r.json(), url).toEqual({ fout: 'Nog aan het laden' });
      }
    });
  });

  describe('met gegevens', () => {
    beforeEach(geladen);

    it('levert inzicht dat het contract haalt', async () => {
      const r = await app.inject('/api/inzicht');
      expect(r.statusCode).toBe(200);
      const i = InzichtSchema.parse(r.json());
      expect(i.groepen.reduce((s, g) => s + g.totaal, 0)).toBe(i.uitgaven.totaal);
    });

    it('voegt een categorie toe via de app en draait dat terug', async () => {
      const r = await post('/api/categorieen', { naam: 'Verzekeringen', groep: 'Verzekeringen' });
      expect(r.statusCode).toBe(200);
      const u = CategorieMakenUitkomstSchema.parse(r.json());
      const opties = OptiesSchema.parse((await app.inject('/api/opties')).json());
      expect(opties.categorieen.find((c) => c.id === u.id)).toMatchObject({
        naam: 'Verzekeringen',
        groep: 'Verzekeringen',
      });
      expect((await post('/api/categorieen', { naam: 'Verzekeringen', groep: 'Wonen' })).statusCode).toBe(409);
      expect((await post('/api/categorieen', { naam: 'X', groep: 'Wonen' })).statusCode).toBe(400);
      expect((await post('/api/categorieen', { naam: 'Andere', groep: 'Wonen' }, {})).statusCode).toBe(403);
      const terug = await post(`/api/wijzigingen/${u.groep}/terugdraaien`, {});
      expect(TerugdraaiUitkomstSchema.parse(terug.json()).teruggedraaid).toBe(1);
    });

    describe('nakijken', () => {
      it('toont wat nog een categorie nodig heeft, met een voorstel uit de eigen geschiedenis', async () => {
        const r = await app.inject('/api/nakijken');
        expect(r.statusCode).toBe(200);
        const n = NakijkenSchema.parse(r.json());
        expect(n.periode).toBe('recent');
        expect(n.totaal).toBeGreaterThanOrEqual(2);
        expect(n.items.every((i) => i.transactie.indeelbaar && i.transactie.categorieId === null)).toBe(true);
        const jumbo = n.items.find((i) => i.transactie.naam === 'Jumbo');
        expect(jumbo?.lokaal).toMatchObject({ categorie: 'Boodschappen' });
      });
    });

    it('meldt gezond en geeft het tijdstip van laden', async () => {
      const r = await app.inject('/api/gezond');
      expect(r.statusCode).toBe(200);
      expect(GezondSchema.parse(r.json())).toEqual({ ok: true, fout: null, geladen: NU.toISOString() });
    });

    it('levert een dashboard dat het contract haalt', async () => {
      const r = await app.inject('/api/dashboard');
      expect(r.statusCode).toBe(200);
      const d = DashboardSchema.parse(r.json());
      expect(d.meta).toMatchObject({ vandaag: VANDAAG, maand: '2026-09', naam: 'Demo' });
      expect(d.vermogen.netto).toBe(d.vermogen.bezit - d.vermogen.schuld);
    });

    describe('rekeningen', () => {
      it('levert de rekeningen in het contract, met het banksaldo als het klopt', async () => {
        const r = await app.inject('/api/rekeningen');
        expect(r.statusCode).toBe(200);
        const data = RekeningenSchema.parse(r.json());
        // Drie gekoppelde rekeningen in de demo, PayPal meegeteld al staat die niet in de lijst.
        expect(data.bankControle).toEqual({ gecontroleerd: 3, klopt: 3, wijktAf: 0 });
        const alle = data.groepen.flatMap((g) => g.rekeningen);
        expect(alle.filter((x) => x.bank?.status === 'klopt').map((x) => x.naam)).toEqual([
          'Hoofdrekening',
          'Betaalrekening',
        ]);
        expect(alle.some((x) => x.naam === 'PayPal')).toBe(false);
      });

      it('komt op hetzelfde nettovermogen uit als het Dashboard', async () => {
        const rekeningen = RekeningenSchema.parse((await app.inject('/api/rekeningen')).json());
        const dashboard = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        expect(rekeningen.netto).toBe(dashboard.vermogen.netto);
        expect(rekeningen.bezit).toBe(dashboard.vermogen.bezit);
        expect(rekeningen.schuld).toBe(dashboard.vermogen.schuld);
        expect(rekeningen.verloop.geld?.nu).toBe(dashboard.geldOpRekeningen?.nu);
      });

      it('levert één rekening met haar verloop en weigert een onbekende of verborgen rekening', async () => {
        const lijst = RekeningenSchema.parse((await app.inject('/api/rekeningen')).json());
        const hoofd = lijst.groepen.flatMap((g) => g.rekeningen).find((x) => x.naam === 'Hoofdrekening');
        const r = await app.inject(`/api/rekeningen/${hoofd?.id}`);
        expect(r.statusCode).toBe(200);
        const detail = RekeningDetailSchema.parse(r.json());
        expect(detail.rekening).toEqual(hoofd);
        expect(detail.verloop?.nu).toBe(hoofd?.saldo);
        expect((await app.inject('/api/rekeningen/bestaat-niet')).statusCode).toBe(404);
        expect((await app.inject('/api/rekeningen/rek-paypal')).json()).toEqual({ fout: 'Rekening niet gevonden' });
      });
    });

    describe('transacties', () => {
      const lijst = async (query = '') =>
        TransactieLijstSchema.parse((await app.inject(`/api/transacties${query}`)).json());

      it('levert de nieuwste eerst, per pagina, met een cursor naar de volgende', async () => {
        const eerste = await lijst();
        expect(eerste.rijen).toHaveLength(50);
        expect(eerste.aantal).toBeGreaterThan(300);
        expect(eerste.toekomstig).toBe(1);
        expect(eerste.volgende).not.toBeNull();
        const tweede = await lijst(`?cursor=${eerste.volgende}`);
        expect(tweede.rijen[0]?.id).not.toBe(eerste.rijen[0]?.id);
        const laatsteVan1 = eerste.rijen.at(-1)?.datum ?? '';
        expect((tweede.rijen[0]?.datum ?? '') <= laatsteVan1).toBe(true);
      });

      it('filtert, ook met een herhaald veld in het adres', async () => {
        const geen = await lijst('?categorie=geen');
        expect(geen.aantal).toBe(3);
        expect(geen.rijen.every((x) => x.soort === 'geen')).toBe(true);
        const twee = await lijst('?rekening=rek-creditcard&rekening=rek-buffer&limit=200');
        expect(new Set(twee.rijen.map((x) => x.rekening))).toEqual(new Set(['Creditcard', 'Buffer']));
        const tekst = await lijst('?q=netflix&soort=uit');
        expect(tekst.rijen.length).toBeGreaterThan(20);
        expect(tekst.rijen.every((x) => x.naam === 'Netflix')).toBe(true);
      });

      it('komt voor de lopende maand op dezelfde inkomsten en uitgaven uit als het Dashboard', async () => {
        const dashboard = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        const r = await lijst(
          `?van=${dashboard.meta.maand}-01&tot=${dashboard.meta.vandaag}&soort=in&soort=uit&limit=1`,
        );
        expect(r.in).toBe(dashboard.dezeMaand.inkomen);
        expect(r.uit).toBe(dashboard.dezeMaand.uitgaven);
      });

      it('kasstroom komt per maand op hetzelfde uit als het Dashboard en weigert een onmogelijk bereik', async () => {
        const dashboard = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        const r = await app.inject('/api/kasstroom?per=maand');
        expect(r.statusCode).toBe(200);
        const k = KasstroomSchema.parse(r.json());
        for (const m of dashboard.kasstroom.maanden) {
          expect(
            k.perioden.find((p) => p.sleutel === m.m),
            m.m,
          ).toMatchObject({ in: m.in, uit: m.uit });
        }
        expect(k.sankey.stromen.length).toBeGreaterThan(0);
        const kwartaal = KasstroomSchema.parse((await app.inject('/api/kasstroom?per=kwartaal')).json());
        expect(kwartaal.perioden.every((p) => /^\d{4}-K[1-4]$/.test(p.sleutel))).toBe(true);
        const fout = await app.inject('/api/kasstroom?van=2026-08&tot=2026-06');
        expect(fout.statusCode).toBe(400);
        expect(fout.json()).toEqual({ fout: 'Het bereik begint na het einde.' });
        expect((await app.inject('/api/kasstroom?per=week')).statusCode).toBe(400);
      });

      it('rapport: uitgaven per maand gelijk aan Kasstroom, als CSV te downloaden', async () => {
        const r = RapportSchema.parse(
          (await app.inject('/api/rapport?soort=uitgaven&periode=6m&per=maand&groepeer=categorie')).json(),
        );
        const k = KasstroomSchema.parse((await app.inject('/api/kasstroom?per=maand')).json());
        r.vakken.forEach((v, i) => {
          const periode = k.perioden.find((p) => p.sleutel === v.sleutel);
          if (periode)
            expect(
              r.reeksen.reduce((s, x) => s + (x.waarden[i] ?? 0), 0),
              v.sleutel,
            ).toBe(periode.uit);
        });
        const csv = await app.inject('/api/rapport.csv?soort=uitgaven&periode=6m&per=maand');
        expect(csv.statusCode).toBe(200);
        expect(csv.headers['content-type']).toMatch(/^text\/csv/);
        expect(csv.headers['content-disposition']).toMatch(
          /^attachment; filename="rapport-uitgaven-\d{4}-\d{2}-\d{2}-/,
        );
        expect(csv.body.charCodeAt(0)).toBe(0xfeff);
        expect(csv.body.slice(1).startsWith('Periode;Van;Tot;')).toBe(true);
        const fout = await app.inject('/api/rapport?periode=eigen');
        expect(fout.statusCode).toBe(400);
        expect(fout.json()).toEqual({ fout: 'Kies bij een eigen periode een begin- en einddatum.' });
      });

      it('rapport: weergaven bewaren en verwijderen alleen vanuit de app', async () => {
        const vraag = { soort: 'inkomsten', periode: '12m' };
        expect((await post('/api/rapporten/weergaven', { naam: 'Inkomen', vraag }, {})).statusCode).toBe(403);
        const bewaard = await post('/api/rapporten/weergaven', { naam: 'Inkomen', vraag });
        expect(bewaard.statusCode).toBe(200);
        const lijst = RapportWeergavenSchema.parse((await app.inject('/api/rapporten/weergaven')).json());
        expect(lijst.weergaven.map((w) => w.naam)).toEqual(['Inkomen']);
        const id = lijst.weergaven[0]?.id;
        expect((await post(`/api/rapporten/weergaven/${id}/verwijderen`, {})).json()).toEqual({ weergaven: [] });
        expect((await post(`/api/rapporten/weergaven/${id}/verwijderen`, {})).statusCode).toBe(404);
        expect((await post('/api/rapporten/weergaven', { naam: '', vraag })).statusCode).toBe(400);
      });

      it('budget: werkelijk per maand gelijk aan het Dashboard, zonder plan vóór de planstart', async () => {
        const dashboard = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        const r = await app.inject('/api/budget?van=2026-07&maanden=3');
        expect(r.statusCode).toBe(200);
        const b = BudgetSchema.parse(r.json());
        expect(b.maanden.map((m) => m.maand)).toEqual(['2026-07', '2026-08', '2026-09']);
        b.maanden.forEach((m, i) => {
          const d = dashboard.kasstroom.maanden.find((x) => x.m === m.maand);
          expect(b.uitgaven[i]?.besteed, m.maand).toBe(d?.uit);
          expect(b.uitgaven[i]?.begroot, m.maand).toBeNull();
        });
        expect(b.soort).toBe('envelope');
        expect(b.gezondheid.negatieveBegrotingen).toBe(1);
        expect((await app.inject('/api/budget?maanden=6')).statusCode).toBe(400);
      });

      it('budget: een concept aanpassen gaat alleen vanuit de app en raakt Actual niet', async () => {
        const voor = BudgetVoorstelSchema.parse((await app.inject('/api/budget/voorstel')).json());
        const cat = voor.lagen.find((l) => l.laag === 'flexibel')?.categorieen[0];
        expect(cat).toBeDefined();
        const body = { categorie: cat?.id, bedrag: 12_300, laag: 'vast' };
        expect((await post('/api/budget/concept', body, {})).statusCode).toBe(403);
        const r = await post('/api/budget/concept', body);
        expect(r.statusCode).toBe(200);
        const na = BudgetVoorstelSchema.parse(r.json());
        expect(na.lagen.find((l) => l.laag === 'vast')?.categorieen.find((c) => c.id === cat?.id)).toMatchObject({
          eigen: 12_300,
          bedrag: 12_300,
          laagBron: 'eigen',
        });
        expect((await post('/api/budget/concept', { categorie: cat?.id, laag: 'sparen' })).statusCode).toBe(400);
        expect((await post('/api/budget/concept', { categorie: 'cat-salaris', bedrag: 1 })).statusCode).toBe(400);
        expect((await post('/api/budget/concept', { categorie: cat?.id })).statusCode).toBe(400);
        const gewist = BudgetVoorstelSchema.parse((await post('/api/budget/concept/wissen', {})).json());
        expect(gewist).toEqual(voor);
      });

      it('budget: zet het plan in Actual als tracking-budget, en terugdraaien herstelt het envelopbudget exact', async () => {
        const voorstel = BudgetVoorstelSchema.parse((await app.inject('/api/budget/voorstel')).json());
        const envelopVoor = BudgetSchema.parse((await app.inject('/api/budget?van=2026-07&maanden=5')).json());
        expect(envelopVoor.soort).toBe('envelope');
        expect((await post('/api/budget/toepassen', {}, {})).statusCode).toBe(403);

        const r = await post('/api/budget/toepassen', {});
        expect(r.statusCode).toBe(200);
        const uitkomst = BudgetToepassenUitkomstSchema.parse(r.json());
        expect(uitkomst).toMatchObject({ omgezet: true, van: '2026-10', tot: '2027-09' });
        expect(uitkomst.aantal).toBeGreaterThan(0);

        const na = BudgetSchema.parse((await app.inject('/api/budget?van=2026-10&maanden=3')).json());
        expect(na.soort).toBe('tracking');
        const plan = new Map(voorstel.lagen.flatMap((l) => l.categorieen.map((c) => [c.id, c.bedrag] as const)));
        for (const l of na.lagen)
          for (const g of l.groepen)
            for (const c of g.categorieen)
              for (const cel of c.cellen) expect(cel.begroot, c.naam).toBe(plan.get(c.id) ?? 0);
        // Werkelijk besteed verandert niet door een plan.
        const envelopZelfdeMaand = BudgetSchema.parse((await app.inject('/api/budget?van=2026-07&maanden=5')).json());
        expect(envelopZelfdeMaand.uitgaven.map((c) => c.besteed)).toEqual(envelopVoor.uitgaven.map((c) => c.besteed));

        // Nog eens toepassen: er staat al wat er moet staan.
        expect(BudgetToepassenUitkomstSchema.parse((await post('/api/budget/toepassen', {})).json())).toMatchObject({
          groep: null,
          aantal: 0,
        });

        const lijst = WijzigingenSchema.parse((await app.inject('/api/wijzigingen')).json());
        expect(lijst.groepen[0]).toMatchObject({ id: uitkomst.groep, aantal: uitkomst.aantal });
        const terug = TerugdraaiUitkomstSchema.parse(
          (await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {})).json(),
        );
        expect(terug).toEqual({ teruggedraaid: uitkomst.aantal, overgeslagen: 0, regelVerwijderd: false });
        expect(BudgetSchema.parse((await app.inject('/api/budget?van=2026-07&maanden=5')).json())).toEqual(envelopVoor);
      });

      it('terugkerend: herkent de vaste lasten van de demo en onthoudt bevestigen en negeren', async () => {
        const t = TerugkerendSchema.parse((await app.inject('/api/terugkerend')).json());
        const namen = t.reeksen.map((r) => r.naam);
        for (const naam of ['Verhuurder', 'Netflix', 'Spotify', 'Eneco']) expect(namen, naam).toContain(naam);
        const netflix = t.reeksen.find((r) => r.naam === 'Netflix');
        expect(netflix).toMatchObject({ ritme: 'maand', abonnement: true, gebruiker: null });
        expect(
          (await post('/api/terugkerend/status', { sleutel: netflix?.sleutel, status: 'genegeerd' }, {})).statusCode,
        ).toBe(403);
        const na = TerugkerendSchema.parse(
          (await post('/api/terugkerend/status', { sleutel: netflix?.sleutel, status: 'genegeerd' })).json(),
        );
        expect(na.reeksen.map((r) => r.naam)).not.toContain('Netflix');
        expect(na.genegeerd.map((r) => r.naam)).toEqual(['Netflix']);
        const terug = TerugkerendSchema.parse(
          (await post('/api/terugkerend/status', { sleutel: netflix?.sleutel, status: null })).json(),
        );
        expect(terug.reeksen.map((r) => r.naam)).toContain('Netflix');
      });

      it('terugkerend: zet een bevestigde reeks als terugkerende post in Actual en draait dat terug', async () => {
        const t = TerugkerendSchema.parse((await app.inject('/api/terugkerend')).json());
        const eneco = t.reeksen.find((r) => r.naam === 'Eneco');
        expect(eneco).toMatchObject({ schema: null });
        expect(eneco?.betalerId).toBeTruthy();
        expect(t.schemasZonderReeks).toEqual([]);
        const sleutel = eneco?.sleutel ?? '';
        expect((await post('/api/terugkerend/schema', { sleutel }, {})).statusCode).toBe(403);
        expect((await post('/api/terugkerend/schema', { sleutel })).statusCode).toBe(400);
        await post('/api/terugkerend/status', { sleutel, status: 'bevestigd' });

        const uitkomst = SchemaMakenUitkomstSchema.parse((await post('/api/terugkerend/schema', { sleutel })).json());
        expect(uitkomst.naam).toBe('Eneco');
        const na = TerugkerendSchema.parse((await app.inject('/api/terugkerend')).json());
        expect(na.reeksen.find((r) => r.sleutel === sleutel)?.schema).toMatchObject({
          id: uitkomst.schema,
          naam: 'Eneco',
        });
        expect((await post('/api/terugkerend/schema', { sleutel })).statusCode).toBe(409);

        const terug = TerugdraaiUitkomstSchema.parse(
          (await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {})).json(),
        );
        expect(terug).toEqual({ teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false });
        const weg = TerugkerendSchema.parse((await app.inject('/api/terugkerend')).json());
        expect(weg.reeksen.find((r) => r.sleutel === sleutel)?.schema).toBeNull();
      });

      it('gezondheid: toont alle controles van de demo, met een samenvatting', async () => {
        const g = GezondheidSchema.parse((await app.inject('/api/gezondheid')).json());
        expect(g.controles.length).toBeGreaterThan(10);
        expect(g.controles.find((c) => c.sleutel === 'wijzigingslog')?.status).toBe('goed');
        expect(g.controles.find((c) => c.sleutel === 'app-bestanden')?.tekst).toMatch(/doelen\.json/);
        const s = g.samenvatting;
        expect(s.goed + s.letOp + s.fout + s.onbekend).toBe(g.controles.length);
      });

      it('regels: toont alle regels, past er een aan en verwijdert er een, beide terug te draaien', async () => {
        const voor = RegelsSchema.parse((await app.inject('/api/regels')).json());
        expect(voor.samenvatting).toMatchObject({ totaal: 4, ongeldig: 0, nietBeoordeelbaar: 0 });
        const boodschappen = voor.regels.find((r) => r.id === 'regel-boodschappen');
        expect(boodschappen).toMatchObject({ bewerkbaar: { op: 'matches', waarde: 'albert heijn|jumbo' } });
        expect(boodschappen?.geraakt).toBeGreaterThan(0);
        expect(voor.regels.find((r) => r.id === 'regel-oud')).toMatchObject({ geraakt: 0, recent: 0 });

        const proef = RegelProefSchema.parse(
          (
            await post('/api/regels/proef', {
              id: 'regel-boodschappen',
              op: 'matches',
              waarde: 'jumbo',
              categorie: 'cat-boodschappen',
            })
          ).json(),
        );
        expect(proef.totaal).toBeLessThan(boodschappen?.geraakt ?? 0);
        expect(
          (
            await post('/api/regels/regel-boodschappen/wijzigen', {
              op: 'matches',
              waarde: 'jumbo(',
              categorie: 'cat-boodschappen',
            })
          ).statusCode,
        ).toBe(400);
        expect(
          (
            await post(
              '/api/regels/regel-boodschappen/wijzigen',
              { op: 'matches', waarde: 'jumbo', categorie: 'cat-boodschappen' },
              {},
            )
          ).statusCode,
        ).toBe(403);

        const gewijzigd = RegelWijzigingUitkomstSchema.parse(
          (
            await post('/api/regels/regel-boodschappen/wijzigen', {
              op: 'matches',
              waarde: 'jumbo',
              categorie: 'cat-boodschappen',
            })
          ).json(),
        );
        const na = RegelsSchema.parse((await app.inject('/api/regels')).json());
        expect(na.regels.find((r) => r.id === 'regel-boodschappen')?.bewerkbaar?.waarde).toBe('jumbo');
        const weg = RegelWijzigingUitkomstSchema.parse((await post('/api/regels/regel-oud/verwijderen', {})).json());
        expect(RegelsSchema.parse((await app.inject('/api/regels')).json()).samenvatting.totaal).toBe(3);
        expect((await post('/api/regels/regel-oud/verwijderen', {})).statusCode).toBe(404);

        for (const groep of [weg.groep, gewijzigd.groep]) {
          expect(
            TerugdraaiUitkomstSchema.parse((await post(`/api/wijzigingen/${groep}/terugdraaien`, {})).json()),
          ).toEqual({
            teruggedraaid: 1,
            overgeslagen: 0,
            regelVerwijderd: false,
          });
        }
        const terug = RegelsSchema.parse((await app.inject('/api/regels')).json());
        // De verwijderde regel komt terug met dezelfde inhoud; Actual geeft haar een nieuw id.
        const zonderId = (r: Regels) => r.regels.map(({ id: _id, ...rest }) => rest);
        expect(zonderId(terug)).toEqual(zonderId(voor));
        expect(terug.regels.some((r) => r.id === 'regel-oud')).toBe(false);
      });

      it('indeling: begint met de standaard en verplaatst een spaarpot, met gevolgen voor vermogen en lijsten', async () => {
        const start = IndelingSchema.parse((await app.inject('/api/indeling')).json());
        expect(start.bron).toBe('standaard');
        const rol = (i: typeof start, naam: string) => i.rekeningen.find((r) => r.naam === naam)?.rol;
        expect([
          rol(start, 'Hoofdrekening'),
          rol(start, 'Buffer'),
          rol(start, 'Creditcard'),
          rol(start, 'PayPal'),
          rol(start, 'DUO'),
        ]).toEqual(['betalen', 'sparen', 'kaart', 'verborgen', 'automatisch']);
        expect(start.rekeningen[0]?.naam).toBe('Hoofdrekening');
        const id = (naam: string) => start.rekeningen.find((r) => r.naam === naam)?.id ?? '';
        const ids = (rollen: string) => start.rekeningen.filter((r) => r.rol === rollen).map((r) => r.id);
        const vermogenVoor = DashboardSchema.parse((await app.inject('/api/dashboard')).json()).vermogen.netto;

        const invoer = {
          betalen: ids('betalen').reverse(),
          potten: ids('sparen').filter((x) => x !== id('Transport')),
          kaart: id('Creditcard'),
          verborgen: [...ids('verborgen'), id('Transport')],
        };
        expect((await post('/api/indeling', invoer, {})).statusCode).toBe(403);
        expect((await post('/api/indeling', { ...invoer, potten: [...invoer.potten, id('PayPal')] })).statusCode).toBe(
          400,
        );
        expect((await post('/api/indeling', { ...invoer, kaart: 'bestaat-niet' })).statusCode).toBe(400);

        const na = IndelingSchema.parse((await post('/api/indeling', invoer)).json());
        expect(na.bron).toBe('app');
        expect(rol(na, 'Transport')).toBe('verborgen');
        expect(na.rekeningen[0]?.naam).toBe('Betaalrekening');
        const rekeningen = RekeningenSchema.parse((await app.inject('/api/rekeningen')).json());
        expect(rekeningen.groepen.find((g) => g.sleutel === 'betalen')?.rekeningen.map((r) => r.naam)).toEqual([
          'Betaalrekening',
          'Hoofdrekening',
        ]);
        expect(rekeningen.nietMee.map((x) => x.naam)).toContain('Transport');
        const transport = start.rekeningen.find((r) => r.naam === 'Transport')?.saldo ?? 0;
        expect(DashboardSchema.parse((await app.inject('/api/dashboard')).json()).vermogen.netto).toBe(
          vermogenVoor - transport,
        );
      });

      it('creditcard: toont eerst wat de import doet, importeert precies dat, en draait het terug', async () => {
        const snapshot = () => gegevens.huidig?.snapshot;
        const kaart = snapshot()?.accounts.find((a) => a.name === 'Creditcard');
        const bol = snapshot()?.tx.find((t) => t.account === kaart?.id && t.imported_payee === 'BOL');
        expect(bol).toBeDefined();
        const kop = 'Datum;Naam / Omschrijving;Mutatiesoort;Af Bij;Bedrag (EUR);Mededelingen;Kaartnummer';
        const inhoud = [
          kop,
          `${bol?.date};BOL.COM AMSTERDAM;Betaling;Af;23,50;;2124`,
          '2026-09-29;NIEUWE WINKEL;Betaling;Af;12,34;;2124',
          '2026-09-29;ALBERT HEIJN 9999;Betaling;Af;5,00;;2124',
        ].join(String.fromCharCode(10));
        const aantalVoor = snapshot()?.tx.length ?? 0;

        const v = KaartVoorbeeldSchema.parse((await post('/api/creditcard/voorbeeld', { inhoud })).json());
        expect(v).toMatchObject({ rekening: 'Creditcard', regels: 3, aanwezig: 0, fouten: [] });
        expect(v.nieuw.map((r) => r.naam)).toEqual(['NIEUWE WINKEL', 'ALBERT HEIJN 9999']);
        expect(v.gekoppeld).toEqual([
          {
            datum: bol?.date,
            naam: 'BOL.COM AMSTERDAM',
            bedrag: -2_350,
            bestaand: { datum: bol?.date, naam: 'Bol', bedrag: -2_350 },
          },
        ]);
        expect(snapshot()?.tx.length).toBe(aantalVoor);

        expect((await post('/api/creditcard/importeren', { inhoud, sleutel: v.sleutel }, {})).statusCode).toBe(403);
        expect((await post('/api/creditcard/importeren', { inhoud, sleutel: 'anders' })).statusCode).toBe(409);
        const fout = KaartVoorbeeldSchema.parse(
          (await post('/api/creditcard/voorbeeld', { inhoud: 'Datum;Bedrag' })).json(),
        );
        expect(fout.fouten).toHaveLength(1);
        expect(fout.sleutel).toBe('');

        const u = KaartImportUitkomstSchema.parse(
          (await post('/api/creditcard/importeren', { inhoud, sleutel: v.sleutel })).json(),
        );
        expect(u).toMatchObject({ toegevoegd: 2, gekoppeld: 1, ingedeeld: 1 });
        expect(snapshot()?.tx.length).toBe(aantalVoor + 2);
        expect(snapshot()?.tx.find((t) => t.id === bol?.id)?.imported_payee).toBe('BOL.COM AMSTERDAM');

        const opnieuw = KaartVoorbeeldSchema.parse((await post('/api/creditcard/voorbeeld', { inhoud })).json());
        expect(opnieuw).toMatchObject({ aanwezig: 3, nieuw: [], gekoppeld: [] });
        expect((await post('/api/creditcard/importeren', { inhoud, sleutel: opnieuw.sleutel })).statusCode).toBe(400);

        const terug = TerugdraaiUitkomstSchema.parse(
          (await post(`/api/wijzigingen/${u.groep}/terugdraaien`, {})).json(),
        );
        expect(terug).toEqual({ teruggedraaid: 3, overgeslagen: 0, regelVerwijderd: false });
        expect(snapshot()?.tx.length).toBe(aantalVoor);
        // In de demo ontbreken deze twee velden; Actual heeft ze altijd (leeg en niet afgestemd).
        expect(snapshot()?.tx.find((t) => t.id === bol?.id)).toEqual({ ...bol, imported_id: null, cleared: false });
      });

      it('categorieën: toont het voorstel, en weigert omzetten als het niet past of zonder de juiste sleutel', async () => {
        const v = CategorieOmzettingSchema.parse((await app.inject('/api/categorieen/voorstel')).json());
        // De demo heeft een andere indeling dan het voorstel van de echte administratie.
        expect(v.fouten.length).toBeGreaterThan(0);
        expect(v).toMatchObject({ klaar: false, sleutel: '' });
        expect(v.groepen).toHaveLength(14);
        expect((await post('/api/categorieen/omzetten', { sleutel: 'x' }, {})).statusCode).toBe(403);
        expect((await post('/api/categorieen/omzetten', { sleutel: 'x' })).statusCode).toBe(400);
      });

      it('doelen: begint met de demo-doelen en bewaart toevoegen, wijzigen en verwijderen', async () => {
        const start = DoelenSchema.parse((await app.inject('/api/doelen')).json());
        expect(start.bron).toBe('config');
        expect(start.doelen.map((d) => d.id)).toEqual([
          'buffer',
          'reizen',
          'wonen-vervanging',
          'freo-lening',
          'nieuwe-laptop',
        ]);
        expect(start.doelen.find((d) => d.id === 'freo-lening')).toMatchObject({
          soort: 'aflossen',
          resterend: 620_000,
        });
        const transport = start.beschikbaar.find((b) => b.naam === 'Transport');
        expect(transport?.soort).toBe('sparen');

        const nieuw = {
          naam: 'Nieuwe auto',
          rekeningId: transport?.rekeningId ?? null,
          soort: 'sparen',
          doelBedrag: 500_000,
          deadline: '2028-06-30',
          inlegPerMaand: 20_000,
          prioriteit: 6,
          bevestigd: true,
        };
        expect((await post('/api/doelen', nieuw, {})).statusCode).toBe(403);
        expect((await post('/api/doelen', { ...nieuw, rekeningId: 'bestaat-niet' })).statusCode).toBe(400);
        expect((await post('/api/doelen', { ...nieuw, soort: 'aflossen', rekeningId: null })).statusCode).toBe(400);
        expect((await post('/api/doelen', { ...nieuw, id: 'bestaat-niet' })).statusCode).toBe(404);

        const na = DoelenSchema.parse((await post('/api/doelen', nieuw)).json());
        expect(na.bron).toBe('app');
        expect(na.doelen.at(-1)).toMatchObject({ id: 'nieuwe-auto', rekening: 'Transport' });
        expect(na.beschikbaar.map((b) => b.naam)).not.toContain('Transport');
        const nogEen = DoelenSchema.parse((await post('/api/doelen', { ...nieuw, rekeningId: null })).json());
        expect(nogEen.doelen.at(-1)?.id).toBe('nieuwe-auto-2');

        const gewijzigd = DoelenSchema.parse(
          (
            await post('/api/doelen', { ...nieuw, id: 'buffer', naam: 'Buffer', doelBedrag: 1_000, prioriteit: 1 })
          ).json(),
        );
        expect(gewijzigd.doelen[0]).toMatchObject({ id: 'buffer', doelBedrag: 1_000, status: 'bereikt' });

        expect((await post('/api/doelen/reizen/verwijderen', {}, {})).statusCode).toBe(403);
        const weg = DoelenSchema.parse((await post('/api/doelen/reizen/verwijderen', {})).json());
        expect(weg.doelen.map((d) => d.id)).not.toContain('reizen');
        expect((await post('/api/doelen/reizen/verwijderen', {})).statusCode).toBe(404);
      });

      it('geeft de schone naam van een tegenpartij die alleen de bank kende', async () => {
        const r = await lijst('?q=bakkerij');
        expect(r.rijen[0]).toMatchObject({ naam: 'Bakkerij De Graaf', bank: 'BAKKERIJ DE GRAAF 5521 UTRECHT NLD' });
      });

      it('weigert een onbekende cursor en ongeldige invoer met een duidelijke fout', async () => {
        const kapot = await app.inject('/api/transacties?cursor=onzin');
        expect(kapot.statusCode).toBe(400);
        expect(kapot.json()).toEqual({ fout: 'Ongeldige cursor' });
        expect((await app.inject('/api/transacties?limit=0')).json()).toEqual({ fout: 'Ongeldige invoer' });
        expect((await app.inject('/api/transacties?limit=500')).statusCode).toBe(400);
        expect((await app.inject('/api/transacties?van=gisteren')).statusCode).toBe(400);
        expect((await app.inject('/api/transacties?soort=onzin')).statusCode).toBe(400);
      });

      it('levert één transactie op id, gelijk aan de rij in de lijst', async () => {
        const rij = (await lijst()).rijen[3];
        const r = await app.inject(`/api/transacties/${rij?.id}`);
        expect(r.statusCode).toBe(200);
        expect(TransactieSchema.parse(r.json())).toEqual(rij);
        expect((await app.inject('/api/transacties/bestaat-niet')).statusCode).toBe(404);
      });

      it('levert de opties voor filters en categoriekiezer, zonder verborgen rekeningen', async () => {
        const r = await app.inject('/api/opties');
        expect(r.statusCode).toBe(200);
        const opties = OptiesSchema.parse(r.json());
        expect(opties.vandaag).toBe(VANDAAG);
        expect(opties.rekeningen.some((x) => x.naam === 'PayPal')).toBe(false);
        expect(opties.rekeningen.find((x) => x.naam === 'Hoofdrekening')).toMatchObject({ groep: 'betalen' });
        expect(opties.categorieen.find((x) => x.naam === 'Salaris')).toMatchObject({
          inkomen: true,
          groep: 'Inkomen',
          telt: 'in',
        });
        // Wat een categorie voor de cijfers betekent: uitgave, of vermogensopbouw die niet als uitgave telt.
        expect(opties.categorieen.find((x) => x.naam === 'Boodschappen')?.telt).toBe('uit');
        expect(opties.categorieen.find((x) => x.naam === 'Sparen')?.telt).toBe('intern');
      });
    });

    describe('wijzigen', () => {
      const zonderCategorie = async () =>
        TransactieLijstSchema.parse((await app.inject('/api/transacties?categorie=geen&limit=200')).json());
      const rij = async (id: string) => TransactieSchema.parse((await app.inject(`/api/transacties/${id}`)).json());

      it('weigert alle schrijfroutes zonder de juiste herkomst of zonder JSON', async () => {
        const routes: Array<[string, unknown]> = [
          ['/api/categoriseer', { ids: ['x'], categorie: null }],
          ['/api/eenmalig', { ids: ['x'], eenmalig: true }],
          ['/api/regels/voorbeeld', { tekst: 'bol', categorie: 'cat-boodschappen' }],
          ['/api/regels', { tekst: 'bol', categorie: 'cat-boodschappen', toepassen: 'geen' }],
          ['/api/wijzigingen/w-1/terugdraaien', {}],
        ];
        for (const [url, body] of routes) {
          expect((await post(url, body, {})).statusCode, url).toBe(403);
          expect((await post(url, body, { origin: 'https://kwaad.example' })).statusCode, url).toBe(403);
          const geenJson = await app.inject({
            method: 'POST',
            url,
            payload: 'x=1',
            headers: { origin: ORIGIN, 'content-type': 'text/plain' },
          });
          expect(geenJson.statusCode, url).toBe(415);
        }
      });

      it('markeert een uitgave als eenmalig: totalen blijven, het gemiddelde niet, en terugdraaien herstelt', async () => {
        const dashVoor = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        const kasVoor = KasstroomSchema.parse((await app.inject('/api/kasstroom?per=maand')).json());
        // Een uitgave uit een volle maand: die telt mee in het gemiddelde.
        const volle = kasVoor.perioden.find((p) => p.volledig);
        const lijst = TransactieLijstSchema.parse(
          (await app.inject(`/api/transacties?soort=uit&van=${volle?.van}&tot=${volle?.tot}&limit=1`)).json(),
        );
        const doel = lijst.rijen[0];
        expect(doel?.eenmalig).toBe(false);

        const r = await post('/api/eenmalig', { ids: [doel?.id], eenmalig: true });
        expect(r.statusCode).toBe(200);
        const uitkomst = CategoriseerUitkomstSchema.parse(r.json());
        expect((await rij(doel?.id ?? '')).eenmalig).toBe(true);
        const kasNa = KasstroomSchema.parse((await app.inject('/api/kasstroom?per=maand')).json());
        expect(kasNa.perioden).toEqual(kasVoor.perioden);
        expect(kasNa.gemiddeld?.eenmalig).toBe(1);
        expect(kasNa.gemiddeld?.uit).toBeLessThan(kasVoor.gemiddeld?.uit ?? 0);
        const dashNa = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        expect(dashNa.kasstroom.maanden).toEqual(dashVoor.kasstroom.maanden);
        expect(dashNa.kasstroom.samenvatting.gemiddeldOver).toBe(kasNa.gemiddeld?.over);
        const alleen = TransactieLijstSchema.parse((await app.inject('/api/transacties?eenmalig=true')).json());
        expect(alleen.rijen.map((x) => x.id)).toEqual([doel?.id]);

        expect((await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {})).statusCode).toBe(200);
        expect((await rij(doel?.id ?? '')).eenmalig).toBe(false);
        expect(KasstroomSchema.parse((await app.inject('/api/kasstroom?per=maand')).json())).toEqual(kasVoor);
      });

      it('deelt een transactie in, laat het zien op de andere schermen en draait het terug', async () => {
        const voor = await zonderCategorie();
        const doel = voor.rijen[0];
        expect(doel).toBeDefined();
        const dashVoor = DashboardSchema.parse((await app.inject('/api/dashboard')).json());

        const r = await post('/api/categoriseer', { ids: [doel?.id], categorie: 'cat-boodschappen' });
        expect(r.statusCode).toBe(200);
        const uitkomst = CategoriseerUitkomstSchema.parse(r.json());
        expect(uitkomst).toMatchObject({ aantal: 1, ongewijzigd: 0 });
        expect((await rij(doel?.id ?? '')).categorie).toBe('Boodschappen');
        // Eén minder zonder categorie, en het Dashboard weet het ook.
        expect((await zonderCategorie()).aantal).toBe(voor.aantal - 1);
        const dashNa = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
        expect(dashNa.teBeoordelen.aantal).toBe(dashVoor.teBeoordelen.aantal - 1);

        const lijst = WijzigingenSchema.parse((await app.inject('/api/wijzigingen')).json());
        expect(lijst.groepen[0]).toMatchObject({ id: uitkomst.groep, aantal: 1, teruggedraaid: null });

        const terug = await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {});
        expect(terug.statusCode).toBe(200);
        expect(TerugdraaiUitkomstSchema.parse(terug.json())).toEqual({
          teruggedraaid: 1,
          overgeslagen: 0,
          regelVerwijderd: false,
        });
        expect((await rij(doel?.id ?? '')).categorie).toBeNull();
        expect((await zonderCategorie()).aantal).toBe(voor.aantal);
        // Niet twee keer.
        expect((await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {})).statusCode).toBe(409);
      });

      it('deelt meerdere transacties in één keer in', async () => {
        const ids = (await zonderCategorie()).rijen.map((x) => x.id);
        const r = await post('/api/categoriseer', { ids, categorie: 'cat-boodschappen' });
        expect(CategoriseerUitkomstSchema.parse(r.json())).toMatchObject({ aantal: ids.length });
        expect((await zonderCategorie()).aantal).toBe(0);
      });

      it('weigert ongeldige invoer en wat geen categorie kan krijgen, met de reden', async () => {
        expect((await post('/api/categoriseer', { ids: [], categorie: null })).statusCode).toBe(400);
        expect((await post('/api/categoriseer', { ids: ['a', 'a'], categorie: null })).statusCode).toBe(400);
        expect((await post('/api/categoriseer', { ids: ['a'], categorie: '' })).statusCode).toBe(400);
        expect(
          (await post('/api/categoriseer', { ids: Array.from({ length: 501 }, (_, i) => `t${i}`), categorie: null }))
            .statusCode,
        ).toBe(400);
        const overboeking = (await app.inject('/api/transacties?soort=intern&limit=200'))
          .json()
          .rijen.find((x: { overboeking: unknown }) => x.overboeking);
        const geweigerd = await post('/api/categoriseer', { ids: [overboeking.id], categorie: 'cat-boodschappen' });
        expect(geweigerd.statusCode).toBe(409);
        expect(geweigerd.json().fout).toMatch(/overboeking/);
        const onbekend = await post('/api/categoriseer', { ids: ['bestaat-niet'], categorie: 'cat-boodschappen' });
        expect(onbekend.statusCode).toBe(404);
        const doel = (await zonderCategorie()).rijen[0];
        expect((await post('/api/categoriseer', { ids: [doel?.id], categorie: 'cat-bestaat-niet' })).statusCode).toBe(
          400,
        );
      });

      it('laat zien wat een regel raakt en maakt hem met de bestaande transacties erbij', async () => {
        const voorbeeld = await post('/api/regels/voorbeeld', { tekst: 'bakkerij', categorie: 'cat-boodschappen' });
        expect(voorbeeld.statusCode).toBe(200);
        const v = RegelVoorbeeldSchema.parse(voorbeeld.json());
        expect(v).toMatchObject({ totaal: 1, zonderCategorie: 1, anders: 0, gelijk: 0, bestaandeRegel: null });
        expect(v.voorbeelden[0]?.naam).toBe('Bakkerij De Graaf');

        const gemaakt = await post('/api/regels', {
          tekst: 'bakkerij',
          categorie: 'cat-boodschappen',
          toepassen: 'zonder-categorie',
        });
        expect(gemaakt.statusCode).toBe(200);
        const uitkomst = RegelMakenUitkomstSchema.parse(gemaakt.json());
        expect(uitkomst).toMatchObject({ ingedeeld: 1 });
        expect(uitkomst.regelId).toMatch(/^regel-/);
        expect((await rij(v.voorbeelden[0]?.id ?? '')).categorie).toBe('Boodschappen');

        // Dezelfde regel nog een keer: hij bestaat al, dus dit is dubbel en geeft een nette melding in het voorbeeld.
        const nogEens = RegelVoorbeeldSchema.parse(
          (await post('/api/regels/voorbeeld', { tekst: 'bakkerij', categorie: 'cat-boodschappen' })).json(),
        );
        expect(nogEens.bestaandeRegel?.id).toBe(uitkomst.regelId);

        // Terugdraaien haalt de regel weg en zet de indeling terug.
        const terug = TerugdraaiUitkomstSchema.parse(
          (await post(`/api/wijzigingen/${uitkomst.groep}/terugdraaien`, {})).json(),
        );
        expect(terug).toEqual({ teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: true });
        expect((await rij(v.voorbeelden[0]?.id ?? '')).categorie).toBeNull();
        expect(
          RegelVoorbeeldSchema.parse(
            (await post('/api/regels/voorbeeld', { tekst: 'bakkerij', categorie: 'cat-boodschappen' })).json(),
          ).bestaandeRegel,
        ).toBeNull();
      });

      it('weigert een regel met een te korte tekst of een onbekende categorie', async () => {
        expect(
          (await post('/api/regels', { tekst: 'a', categorie: 'cat-boodschappen', toepassen: 'geen' })).statusCode,
        ).toBe(400);
        expect(
          (await post('/api/regels', { tekst: 'bakkerij', categorie: 'cat-bestaat-niet', toepassen: 'geen' }))
            .statusCode,
        ).toBe(400);
        expect(
          (await post('/api/regels', { tekst: 'bakkerij', categorie: 'cat-boodschappen', toepassen: 'misschien' }))
            .statusCode,
        ).toBe(400);
        // Netflix heeft in de demo al een regel naar Streaming.
        const botst = await post('/api/regels', { tekst: 'Netflix', categorie: 'cat-boodschappen', toepassen: 'geen' });
        expect(botst.statusCode).toBe(409);
        expect(botst.json().fout).toMatch(/al een regel/);
      });

      it('zegt dat een wijziging niet bestaat', async () => {
        expect((await post('/api/wijzigingen/w-bestaatniet/terugdraaien', {})).statusCode).toBe(404);
      });

      it('geeft het wijzigingslog een limiet', async () => {
        const ids = (await zonderCategorie()).rijen.map((x) => x.id);
        for (const id of ids) await post('/api/categoriseer', { ids: [id], categorie: 'cat-boodschappen' });
        expect(WijzigingenSchema.parse((await app.inject('/api/wijzigingen?limit=2')).json()).groepen).toHaveLength(2);
        expect((await app.inject('/api/wijzigingen?limit=0')).statusCode).toBe(400);
      });
    });

    it('geeft een verse, niet-gecachte respons', async () => {
      const r = await app.inject('/api/dashboard');
      expect(r.headers['cache-control']).toBe('no-store');
    });

    it('meldt een verouderde stand als de laatste verversing mislukte', async () => {
      const kapot = new FixtureBron({ vandaag: VANDAAG });
      kapot.laad = async () => {
        throw new Error('geen verbinding');
      };
      // Zelfde stand behouden, maar de volgende poging mislukt.
      const oorspronkelijk = gegevens.huidig;
      (gegevens as unknown as { bron: unknown }).bron = kapot;
      await gegevens.ververs().catch(() => undefined);
      expect(gegevens.huidig).toBe(oorspronkelijk);
      const d = DashboardSchema.parse((await app.inject('/api/dashboard')).json());
      expect(d.aandacht[0]).toMatchObject({ sleutel: 'verversen-mislukt', niveau: 'fout' });
    });

    it('geeft voor onbekende adressen een nette 404', async () => {
      const r = await app.inject('/api/bestaat-niet');
      expect(r.statusCode).toBe(404);
      expect(r.json()).toEqual({ fout: 'Onbekend adres' });
    });

    describe('POST /api/vernieuw', () => {
      it('weigert zonder de juiste herkomst', async () => {
        expect((await post('/api/vernieuw', {}, {})).statusCode).toBe(403);
        expect((await post('/api/vernieuw', {}, { origin: 'https://kwaad.example' })).statusCode).toBe(403);
      });

      it('leest opnieuw uit Actual vanuit de app zelf', async () => {
        const r = await post('/api/vernieuw', {});
        expect(r.statusCode).toBe(200);
        expect(r.json()).toMatchObject({ ok: true });
      });
    });
  });
});
