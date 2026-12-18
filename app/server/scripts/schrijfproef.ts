/**
 * Proeft alle schrijfacties van de app uit op een losgekoppelde KOPIE van je
 * administratie, met de echte Actual-API en echte gegevens, zonder dat er iets
 * naar de echte administratie kan. Draai dit voordat een nieuwe schrijfactie
 * op de echte administratie mag, en na elke wijziging aan `schrijven.ts` of
 * `bron/actual.ts`.
 *
 * Wat er gebeurt:
 *   1. De lokale kopie van het budget (actual/.actual-api-cache) wordt naar een
 *      tijdelijke map gekopieerd, en de koppeling met de server wordt daar uit
 *      gehaald (cloudFileId en groupId), zodat synchroniseren fysiek onmogelijk is.
 *   2. Eén transactie indelen en terugdraaien.
 *   3. Dertig transacties tegelijk indelen en terugdraaien.
 *   4. Een regel maken die bestaande transacties overschrijft, en alles terugdraaien.
 *   5. Transacties als eenmalig markeren (#eenmalig in de notitie) en terugdraaien.
 *   6. Het budget opschonen: tracking-budget met het voorstel, en terugdraaien naar het envelopbudget.
 *   7. Een bevestigde terugkerende reeks als terugkerende post (schedule) maken, en terugdraaien.
 *   8. Een bestaande regel aanpassen en een regel verwijderen, en beide terugdraaien.
 *   9. De creditcard-export: de echte export uit input/ (alles bekend) en een proefbestand importeren en terugdraaien.
 *   5. Een overboeking indelen moet geweigerd worden.
 *   6. Na afloop is elke transactie, op elk veld, weer precies als in het begin.
 *
 * Toont alleen aantallen en uitkomsten, geen namen of bedragen.
 *
 * Gebruik (vanuit app/): npx tsx server/scripts/schrijfproef.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { LiveActual } from '../src/bron/actual';
import { Boek } from '../src/domein/boek';
import { budgetVoorstel } from '../src/domein/budget';
import { amsterdamseDatum, plusMaanden } from '../src/domein/datum';
import { bewerkbareVoorwaarde, regelKern } from '../src/domein/regelmodel';
import { raakvlakken } from '../src/domein/regels';
import { herkenTerugkerend } from '../src/domein/terugkerend';
import type { Snapshot } from '../src/domein/types';
import { zoekSleutel } from '../src/domein/winkel';
import { HttpFout } from '../src/fout';
import { Gegevens } from '../src/gegevens';
import { Schrijver } from '../src/schrijven';
import { Wijzigingslog } from '../src/wijzigingslog';

const hier = path.dirname(fileURLToPath(import.meta.url));
const opslag = path.resolve(hier, '..', '..', '..', 'actual', '.actual-api-cache');

let fouten = 0;
const controle = (naam: string, goed: boolean, detail = '') => {
  if (!goed) fouten++;
  console.log(`${goed ? 'OK  ' : 'FOUT'} ${naam}${detail ? ` (${detail})` : ''}`);
};

/** Alle verschillen tussen twee standen: welke transactie, welk veld. */
function verschillen(a: Snapshot, b: Snapshot): Array<{ id: string; veld: string }> {
  const uit: Array<{ id: string; veld: string }> = [];
  const perId = new Map(b.tx.map((t) => [t.id, t]));
  if (a.tx.length !== b.tx.length) uit.push({ id: '*', veld: `aantal ${a.tx.length} tegenover ${b.tx.length}` });
  for (const t of a.tx) {
    const n = perId.get(t.id);
    if (!n) {
      uit.push({ id: t.id, veld: 'ontbreekt' });
      continue;
    }
    for (const veld of new Set([...Object.keys(t), ...Object.keys(n)]) as Set<keyof typeof t>) {
      if (JSON.stringify(t[veld] ?? null) !== JSON.stringify(n[veld] ?? null))
        uit.push({ id: t.id, veld: String(veld) });
    }
  }
  return uit;
}

// ── 1. Een losgekoppelde kopie maken ─────────────────────────────────────────
const map = fs.readdirSync(opslag).find((m) => fs.existsSync(path.join(opslag, m, 'db.sqlite')));
if (!map) throw new Error(`Geen lokale kopie van het budget gevonden in ${opslag}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-schrijfproef-'));
fs.cpSync(path.join(opslag, map), path.join(tmp, map), { recursive: true });
const metaPad = path.join(tmp, map, 'metadata.json');
const meta = JSON.parse(fs.readFileSync(metaPad, 'utf8')) as Record<string, unknown>;
delete meta.cloudFileId;
delete meta.groupId;
fs.writeFileSync(metaPad, JSON.stringify(meta), 'utf8');
controle('kopie losgekoppeld van de server', !('cloudFileId' in meta) && !('groupId' in meta));

const bron = new LiveActual({ kopie: { dataDir: tmp, map } });
const nu = () => new Date();
const gegevens = new Gegevens(bron, { nu });
const log = new Wijzigingslog(null, nu);
const schrijver = new Schrijver({ bron, gegevens, log, nu });
const rawPayees = () => {
  const db = new DatabaseSync(path.join(tmp, map, 'db.sqlite'), { readOnly: true });
  try {
    return db.prepare('SELECT * FROM payees WHERE tombstone = 0 ORDER BY id').all();
  } finally {
    db.close();
  }
};

try {
  await gegevens.ververs();
  const begin = structuredClone(gegevens.huidig?.snapshot) as Snapshot;
  const beginRegels = (await bron.regels()).length;
  const apiModule = await import('@actual-app/api');
  const actualApi = apiModule.default ?? apiModule;
  // De inhoud van elke regel, zonder id: een teruggezette verwijderde regel krijgt van Actual een nieuw id.
  const sorteerRegels = (regels: Awaited<ReturnType<typeof actualApi.getRules>>) =>
    regels.map(({ id: _id, ...inhoud }) => JSON.stringify(inhoud)).sort();
  const beginAlleRegels = sorteerRegels(await actualApi.getRules());
  const beginRawPayees = rawPayees();
  const boek = new Boek(begin, amsterdamseDatum(nu()));
  console.log(`kopie geladen: ${begin.tx.length} transacties, ${beginRegels} eenvoudige regels`);

  const beschikbaar = boek.tx
    .filter((t) => boek.kanIndelen(t) && boek.categorie(t.category))
    .slice()
    .reverse();
  const uitgaven = begin.categories.filter((c) => !c.is_income && !c.hidden);
  const anderDan = (huidig: string | null | undefined) => uitgaven.find((c) => c.id !== huidig)?.id ?? '';
  const categorieVan = (id: string) => gegevens.huidig?.snapshot.tx.find((t) => t.id === id)?.category ?? null;

  // ── 2. Eén transactie ─────────────────────────────────────────────────────
  const een = beschikbaar[0];
  if (!een) throw new Error('Geen bruikbare transactie om mee te proeven');
  const naarEen = anderDan(een.category);
  const r1 = await schrijver.categoriseer([een.id], naarEen);
  controle('een transactie ingedeeld', r1.aantal === 1 && categorieVan(een.id) === naarEen);
  const na1 = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
  controle(
    'alleen die ene transactie en alleen de categorie is veranderd',
    na1.length === 1 && na1[0]?.veld === 'category',
    `${na1.length} verschil(len)`,
  );
  const t1 = await schrijver.terugdraaien(r1.groep ?? '');
  controle(
    'teruggedraaid',
    t1.teruggedraaid === 1 && verschillen(begin, gegevens.huidig?.snapshot as Snapshot).length === 0,
  );

  // ── 3. Dertig tegelijk ────────────────────────────────────────────────────
  const dertig = beschikbaar.slice(0, 30);
  const naarDertig = anderDan(dertig[0]?.category);
  const start = Date.now();
  const r2 = await schrijver.categoriseer(
    dertig.map((t) => t.id),
    naarDertig,
  );
  const duur = Date.now() - start;
  const verwacht = dertig.filter((t) => t.category !== naarDertig).length;
  controle('dertig transacties in één keer ingedeeld', r2.aantal === verwacht, `${duur} ms`);
  const na2 = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
  controle(
    'alleen de categorie van die transacties is veranderd',
    na2.length === verwacht && na2.every((v) => v.veld === 'category'),
    `${na2.length} verschil(len)`,
  );
  const t2 = await schrijver.terugdraaien(r2.groep ?? '');
  controle(
    'teruggedraaid',
    t2.teruggedraaid === verwacht && verschillen(begin, gegevens.huidig?.snapshot as Snapshot).length === 0,
  );

  // ── 4. Een regel die bestaande transacties overschrijft ──────────────────
  const perSleutel = new Map<string, number>();
  for (const t of beschikbaar) {
    const s = zoekSleutel(t.imported_payee);
    if (s.length >= 4) perSleutel.set(s, (perSleutel.get(s) ?? 0) + 1);
  }
  const kandidaat = [...perSleutel].find(([s, n]) => {
    if (n < 2 || n > 15) return false;
    const raak = raakvlakken(boek, s);
    return raak.length === n && raak.every((t) => boek.categorie(t.category));
  });
  if (kandidaat) {
    const [sleutel, aantal] = kandidaat;
    const raak = raakvlakken(boek, sleutel);
    const naarRegel = anderDan(raak[0]?.category);
    const voorbeeld = await schrijver.regelVoorbeeld(sleutel, naarRegel);
    controle(
      'voorbeeld telt de raakvlakken',
      voorbeeld.totaal === aantal && voorbeeld.bestaandeRegel === null,
      `${aantal} transacties`,
    );
    const r3 = await schrijver.maakRegel({ tekst: sleutel, categorie: naarRegel, toepassen: 'alles' });
    const verwachtRegel = raak.filter((t) => t.category !== naarRegel).length;
    controle('regel gemaakt en bestaande transacties ingedeeld', r3.regelId !== null && r3.ingedeeld === verwachtRegel);
    const regels = await bron.regels();
    const gemaakt = regels.find((r) => r.id === r3.regelId);
    controle(
      'regel staat in Actual met de juiste tekst en categorie',
      gemaakt?.tekst === sleutel && gemaakt.categorie === naarRegel,
    );
    const na3 = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
    controle(
      'alleen de categorie van de geraakte transacties is veranderd',
      na3.length === verwachtRegel && na3.every((v) => v.veld === 'category'),
      `${na3.length} verschil(len)`,
    );
    const t3 = await schrijver.terugdraaien(r3.groep ?? '');
    controle('regel en indeling teruggedraaid', t3.regelVerwijderd && t3.teruggedraaid === verwachtRegel);
    controle('geen regel over', (await bron.regels()).length === beginRegels);
  } else {
    console.log('sla de regelproef over: geen winkel met 2 tot 15 ingedeelde transacties gevonden');
  }

  // ── 5. Een overboeking mag geen categorie krijgen ────────────────────────
  const overboeking = boek.tx.find((t) => boek.isOverboeking(t));
  if (overboeking) {
    const fout = await schrijver.categoriseer([overboeking.id], naarEen).catch((e: unknown) => e);
    controle('een overboeking wordt geweigerd', fout instanceof HttpFout && fout.status === 409);
  }

  // ── 5b. #eenmalig: alleen de notitie verandert, en terugdraaien is exact ──
  {
    // Eén met de tekst van de bank in de notitie, één zonder notitie: de twee gewone gevallen.
    const metBanktekst = beschikbaar.find((t) => (t.notes ?? '').includes('Omschrijving:'));
    const zonderNotitie = beschikbaar.find((t) => !t.notes);
    const ids = [metBanktekst?.id, zonderNotitie?.id].filter((x): x is string => Boolean(x));
    if (ids.length > 0) {
      const r = await schrijver.zetEenmalig({ ids, eenmalig: true });
      const na = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
      controle(
        'als eenmalig gemarkeerd: alleen de notitie van die transacties is veranderd',
        r.aantal === ids.length && na.length === ids.length && na.every((v) => v.veld === 'notes'),
        `${na.length} verschil(len)`,
      );
      const nieuw = new Boek(gegevens.huidig?.snapshot as Snapshot, amsterdamseDatum(nu()));
      controle(
        'Actual bewaart het label en de app herkent het',
        ids.every((id) => nieuw.eenmalig(nieuw.tx.find((t) => t.id === id) as (typeof nieuw.tx)[number])),
      );
      const terug = await schrijver.terugdraaien(r.groep ?? '');
      controle(
        'eenmalig teruggedraaid, notities byte voor byte hersteld',
        terug.teruggedraaid === ids.length && verschillen(begin, gegevens.huidig?.snapshot as Snapshot).length === 0,
      );
    }
    if (overboeking) {
      const fout = await schrijver.zetEenmalig({ ids: [overboeking.id], eenmalig: true }).catch((e: unknown) => e);
      controle('een overboeking kan niet eenmalig worden', fout instanceof HttpFout && fout.status === 409);
    }
  }

  // Handmatige rekeningen: alleen nieuwe, synthetische rekeningen op deze kopie.
  for (const buitenBudget of [false, true]) {
    const datum = boek.vandaag;
    const gemaakt = await schrijver.maakRekening({
      naam: `Schrijfproef ${buitenBudget ? 'buiten' : 'binnen'}`,
      buitenBudget,
      beginsaldo: -12_345,
      datum,
    });
    controle('handmatige rekening met beginsaldo aangemaakt', gemaakt.aantal === 1);
    const hernoemd = await schrijver.wijzigRekeningNaam(gemaakt.rekeningId, `Schrijfproef hernoemd ${buitenBudget}`);
    controle('handmatige rekening hernoemd', hernoemd.aantal === 1);
    if (buitenBudget) {
      const stand = await schrijver.werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum });
      controle('buiten-budget stand op datum bijgewerkt', stand.aantal === 1);
      const gesloten = await schrijver.sluitRekening(gemaakt.rekeningId);
      controle('rekening met nulstand gesloten', gesloten.aantal === 1);
      controle(
        'gesloten rekening heropend met undo',
        (await schrijver.terugdraaien(gesloten.groep ?? '')).teruggedraaid === 1,
      );
      controle(
        'standcorrectie ongedaan gemaakt',
        (await schrijver.terugdraaien(stand.groep ?? '')).teruggedraaid === 1,
      );
    } else {
      const geweigerd = await schrijver
        .werkRekeningStandBij(gemaakt.rekeningId, { saldo: 0, datum })
        .catch((e: unknown) => e);
      controle('stand bijwerken binnen budget geweigerd', geweigerd instanceof HttpFout && geweigerd.status === 409);
    }
    controle(
      'naamwijziging ongedaan gemaakt',
      (await schrijver.terugdraaien(hernoemd.groep ?? '')).teruggedraaid === 1,
    );
    controle(
      'nieuwe rekening en beginsaldo ongedaan gemaakt',
      (await schrijver.terugdraaien(gemaakt.groep ?? '')).teruggedraaid === 1,
    );
  }

  // ── 5c. Het budget: tracking met het voorstel, terug naar het envelopbudget ─
  {
    const budgetVoor = JSON.stringify(gegevens.huidig?.snapshot.budget);
    const voorstel = budgetVoorstel(new Boek(gegevens.huidig?.snapshot as Snapshot, amsterdamseDatum(nu())));
    const start = Date.now();
    const r = await schrijver.budgetToepassen(new Map(), new Map());
    const na = gegevens.huidig?.snapshot as Snapshot;
    controle(
      'budget omgezet naar tracking met het voorstel',
      r.omgezet && na.budget?.soort === 'tracking',
      `${r.aantal} bedragen, ${Date.now() - start} ms`,
    );
    const maanden = Array.from({ length: 12 }, (_, i) => plusMaanden(voorstel.plan.van, i));
    const perMaand = new Map(
      na.budget?.maanden.map((m) => [m.maand, new Map(m.regels.map((x) => [x.categorie, x.begroot]))]),
    );
    const fout = maanden.flatMap((m) =>
      voorstel.lagen.flatMap((l) =>
        l.categorieen.filter((c) => (perMaand.get(m)?.get(c.id) ?? 0) !== c.bedrag).map((c) => `${m} ${c.naam}`),
      ),
    );
    controle(
      'elk planbedrag staat in Actual voor alle twaalf maanden',
      fout.length === 0,
      `${fout.length} afwijking(en)`,
    );
    const tx = verschillen(begin, na);
    controle('geen enkele transactie veranderd door het budget', tx.length === 0, `${tx.length} verschil(len)`);
    const nogEens = await schrijver.budgetToepassen(new Map(), new Map());
    controle('nog eens toepassen doet niets', nogEens.groep === null && nogEens.aantal === 0);
    const terug = await schrijver.terugdraaien(r.groep ?? '');
    const budgetNa = JSON.stringify(gegevens.huidig?.snapshot.budget);
    controle(
      'budget teruggedraaid: envelopbudget exact als in het begin',
      terug.overgeslagen === 0 && gegevens.huidig?.snapshot.budget?.soort === 'envelope' && budgetNa === budgetVoor,
    );
  }

  // ── 5d. Een terugkerende post: maken zonder iets te boeken, en weer weghalen ──
  {
    const postenVoor = JSON.stringify(await actualApi.getSchedules());
    const boek = new Boek(gegevens.huidig?.snapshot as Snapshot, amsterdamseDatum(nu()));
    const reeks = herkenTerugkerend(boek).reeksen.find(
      (r) => r.herkend === 'incasso' && r.ritme === 'maand' && r.betalerId && !r.schema,
    );
    if (!reeks) {
      console.log('sla de proef met terugkerende posten over: geen maandelijkse incasso zonder post gevonden');
    } else {
      const r = await schrijver.maakSchema(reeks.sleutel, new Map([[reeks.sleutel, 'bevestigd' as const]]));
      const posten = (await actualApi.getSchedules()) as Array<{ id: string; posts_transaction: boolean }>;
      const gemaakt = posten.find((p) => p.id === r.schema);
      controle('terugkerende post gemaakt die zelf niets boekt', gemaakt?.posts_transaction === false);
      const na = herkenTerugkerend(new Boek(gegevens.huidig?.snapshot as Snapshot, amsterdamseDatum(nu())), new Map());
      controle(
        'de post hoort weer bij dezelfde reeks',
        na.reeksen.find((x) => x.sleutel === reeks.sleutel)?.schema?.id === r.schema,
      );
      const tx = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
      controle('geen enkele transactie veranderd door de post', tx.length === 0, `${tx.length} verschil(len)`);
      const terug = await schrijver.terugdraaien(r.groep);
      controle(
        'post teruggedraaid: posten exact als in het begin',
        terug.teruggedraaid === 1 && JSON.stringify(await actualApi.getSchedules()) === postenVoor,
      );
    }
  }

  // ── 5e. Een bestaande regel aanpassen en verwijderen, en terugdraaien ──────
  {
    const alle = await bron.alleRegels();
    const doel = alle.find((r) => bewerkbareVoorwaarde(r));
    const boek = new Boek(gegevens.huidig?.snapshot as Snapshot, amsterdamseDatum(nu()));
    if (!doel) {
      console.log('sla de proef met regels aanpassen over: geen bewerkbare regel gevonden');
    } else {
      const v = bewerkbareVoorwaarde(doel);
      const categorie = doel.actions[0]?.value as string;
      // Een tak erbij die niets raakt: de regel verandert, wat ze raakt niet.
      const invoer = {
        op: 'matches' as const,
        waarde: `${v?.op === 'matches' ? v.waarde : 'x'}|zzzfinosproef`,
        categorie,
      };
      const proef = await schrijver.regelProef(boek, { ...invoer, id: doel.id });
      controle('proef van de aangepaste regel', proef.geldig);
      const w = await schrijver.wijzigRegel(doel.id, invoer);
      const gewijzigd = (await bron.alleRegels()).find((r) => r.id === doel.id);
      controle(
        'regel aangepast in Actual, de rest van de regel ongemoeid',
        gewijzigd?.stage === doel.stage && JSON.stringify(gewijzigd?.actions) === JSON.stringify(doel.actions),
      );
      controle(
        'geen transactie veranderd door het aanpassen',
        verschillen(begin, gegevens.huidig?.snapshot as Snapshot).length === 0,
      );
      await schrijver.terugdraaien(w.groep);
      const terug = (await bron.alleRegels()).find((r) => r.id === doel.id);
      controle(
        'aanpassing teruggedraaid: regel exact als in het begin',
        terug !== undefined && regelKern(terug) === regelKern(doel),
      );

      const weg = await schrijver.verwijderRegelUitActual(doel.id);
      controle('regel verwijderd', !(await bron.alleRegels()).some((r) => r.id === doel.id));
      await schrijver.terugdraaien(weg.groep);
      const nieuw = (await bron.alleRegels()).filter((r) => !alle.some((a) => a.id === r.id));
      const hersteld = nieuw[0];
      controle(
        'verwijderen teruggedraaid: dezelfde regel terug (met een nieuw id)',
        nieuw.length === 1 && hersteld !== undefined && regelKern({ ...hersteld, id: doel.id }) === regelKern(doel),
      );
    }
  }

  // ── 5f. De creditcard-export importeren ─────────────────────────────────
  {
    const invoer = path.resolve(hier, '..', '..', '..', 'input');
    const echt = fs.existsSync(invoer)
      ? fs.readdirSync(invoer).find((n) => /^Creditcard_.*\.csv$/i.test(n))
      : undefined;
    if (echt) {
      const v = await schrijver.kaartVoorbeeld(fs.readFileSync(path.join(invoer, echt), 'utf8'));
      controle(
        'echte export: gelezen en vergeleken met Actual',
        v.fouten.length === 0,
        `${v.regels} regels, ${v.aanwezig} al aanwezig, ${v.nieuw.length} nieuw, ${v.gekoppeld.length} gekoppeld`,
      );
      if (v.sleutel && v.nieuw.length + v.gekoppeld.length > 0) {
        const tekst = fs.readFileSync(path.join(invoer, echt), 'utf8');
        const voor = structuredClone(gegevens.huidig?.snapshot) as Snapshot;
        const u = await schrijver.kaartImporteren(tekst, v.sleutel);
        controle(
          'echte export geïmporteerd zoals voorzien',
          u.toegevoegd === v.nieuw.length && u.gekoppeld === v.gekoppeld.length,
        );
        const t = await schrijver.terugdraaien(u.groep);
        const rest = verschillen(voor, gegevens.huidig?.snapshot as Snapshot);
        controle(
          'echte export teruggedraaid: elke boeking weer exact als ervoor',
          t.overgeslagen === 0 && rest.length === 0,
          `${rest.length} verschil(len)`,
        );
      }
    } else {
      console.log('sla de echte export over: geen Creditcard_*.csv in input/');
    }
    const vandaag = amsterdamseDatum(nu());
    const proefbestand = [
      'Datum;Naam / Omschrijving;Mutatiesoort;Af Bij;Bedrag (EUR);Mededelingen;Kaartnummer',
      `${vandaag};FINOS PROEF A;Betaling;Af;1,23;;`,
      `${vandaag};FINOS PROEF B;Betaling;Af;4,56;Proef;`,
    ].join(String.fromCharCode(10));
    const v = await schrijver.kaartVoorbeeld(proefbestand);
    controle('proefbestand: twee nieuwe boekingen in het voorbeeld', v.nieuw.length === 2 && v.sleutel !== '');
    const voorImport = structuredClone(gegevens.huidig?.snapshot) as Snapshot;
    const u = await schrijver.kaartImporteren(proefbestand, v.sleutel);
    const na = gegevens.huidig?.snapshot as Snapshot;
    const anders = verschillen(voorImport, na).filter((x) => x.id !== '*');
    controle(
      'geïmporteerd: precies twee boekingen erbij, verder niets veranderd',
      u.toegevoegd === 2 && na.tx.length === voorImport.tx.length + 2 && anders.length === 0,
      `${anders.length} verschil(len) in bestaande boekingen`,
    );
    const nogEens = await schrijver.kaartVoorbeeld(proefbestand);
    controle(
      'nog eens importeren: alles al aanwezig',
      nogEens.aanwezig === 2 && nogEens.nieuw.length === 0,
      `aanwezig ${nogEens.aanwezig}, nieuw ${nogEens.nieuw.length}, gekoppeld ${nogEens.gekoppeld.length}, fouten: ${nogEens.fouten.join(' ')}`,
    );
    const terug = await schrijver.terugdraaien(u.groep);
    controle('import teruggedraaid', terug.teruggedraaid === 2 && terug.overgeslagen === 0);
  }

  // ── 6. Alles is weer zoals het was ────────────────────────────────────────
  await gegevens.ververs();
  const eind = verschillen(begin, gegevens.huidig?.snapshot as Snapshot);
  controle(
    'na afloop is elke transactie op elk veld weer als in het begin',
    eind.length === 0,
    `${eind.length} verschil(len)`,
  );
  const eindStand = gegevens.huidig;
  if (!eindStand) throw new Error('Geen eindstand om te controleren');
  const eindAccounts = eindStand.snapshot.accounts;
  controle(
    'alle rekeningen weer exact als in het begin',
    eindAccounts.length === begin.accounts.length &&
      begin.accounts.every((a) => JSON.stringify(a) === JSON.stringify(eindAccounts.find((b) => b.id === a.id))),
  );
  const eindRegels = await bron.regels();
  controle(
    'alle regels weer exact als in het begin',
    eindRegels.length === beginRegels &&
      JSON.stringify(sorteerRegels(await actualApi.getRules())) === JSON.stringify(beginAlleRegels),
  );
  const eindPayees = eindStand.snapshot.payees;
  controle(
    'alle betalers weer exact als in het begin',
    eindPayees.length === begin.payees.length &&
      begin.payees.every((p) => JSON.stringify(p) === JSON.stringify(eindPayees.find((n) => n.id === p.id))),
  );
  controle(
    'alle actieve ruwe betalers inclusief transfer-betalers exact hersteld',
    JSON.stringify(rawPayees()) === JSON.stringify(beginRawPayees),
  );
  controle(
    'het wijzigingslog kent alle wijzigingen als teruggedraaid',
    log.recent(50).every((g) => g.teruggedraaid !== null),
  );
} finally {
  // Eerst de database loslaten: Windows laat een open bestand niet verwijderen.
  await bron.sluit();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(fouten === 0 ? '\nAlles in orde.' : `\n${fouten} controle(s) mislukt.`);
process.exit(fouten === 0 ? 0 : 1);
