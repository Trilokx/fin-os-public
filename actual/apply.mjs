/**
 * Zet de Fin OS-structuur in Actual.
 *
 * Wat dit script doet:
 *  1. standaard-categorieen opruimen die je niet gebruikt;
 *  2. de 16 hoofdcategorieen en 67 subcategorieen uit config/ aanleggen;
 *  3. elke transactie de categorie geven die de deterministische
 *     Python-engine (src/finos) heeft bepaald;
 *  4. het openingssaldo corrigeren zodat het saldo per dag aansluit op de
 *     ING-export;
 *  5. regels aanleggen zodat nieuwe bank-sync-transacties automatisch
 *     dezelfde categorie krijgen.
 *
 * Dit script rekent zelf niets uit. Draai eerst: py tools/actual_plan.py
 */
import api from '@actual-app/api';
import fs from 'node:fs';
import { budgetId, dataDir, planFile, serverURL, sessionToken } from './config.mjs';

const dryRun = process.env.ACTUAL_DRY_RUN === '1';

const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const log = (...args) => console.log(...args);
const ONGEBRUIKT = ['Food', 'General', 'Bills', 'Bills (Flexible)', 'Savings', 'Income'];
const LEEG_GROEP = ['Usual Expenses', 'Investments and Savings'];

await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);

  const accounts = await api.getAccounts();
  let groups = await api.getCategoryGroups();
  let categories = await api.getCategories();

  // 1. Opruimen: standaard-categorieen en lege standaardgroepen weg.
  let opgeruimd = 0;
  for (const categorie of categories) {
    if (!ONGEBRUIKT.includes(categorie.name)) continue;
    opgeruimd += 1;
    if (!dryRun) await api.deleteCategory(categorie.id);
  }
  if (!dryRun) {
    groups = await api.getCategoryGroups();
  }
  for (const groep of groups) {
    if (!LEEG_GROEP.includes(groep.name)) continue;
    opgeruimd += 1;
    if (!dryRun) await api.deleteCategoryGroup(groep.id);
  }
  log(`opgeruimd: ${opgeruimd} standaarditem(s)`);

  // 2. Groepen en subcategorieen aanleggen.
  if (!dryRun) {
    groups = await api.getCategoryGroups();
    categories = await api.getCategories();
  }
  const groupIdByName = new Map(groups.map((g) => [g.name.toLowerCase(), g.id]));
  // De standaardgroep 'Income' bevat 'Starting Balances', die Actual nodig
  // heeft. Hernoem hem naar de eigen structuur in plaats van hem te wissen.
  const inkomstenGroep = groups.find((g) => g.name === 'Income');
  if (inkomstenGroep && !groupIdByName.has('inkomen')) {
    if (!dryRun) await api.updateCategoryGroup(inkomstenGroep.id, { name: 'Inkomen' });
    groupIdByName.set('inkomen', inkomstenGroep.id);
  }

  let nieuweGroepen = 0;
  for (const groep of plan.categorieen) {
    if (groupIdByName.has(groep.groep.toLowerCase())) continue;
    nieuweGroepen += 1;
    if (dryRun) continue;
    const id = await api.createCategoryGroup({
      name: groep.groep,
      is_income: groep.groep === 'Inkomen',
      hidden: false,
    });
    groupIdByName.set(groep.groep.toLowerCase(), id);
  }
  if (!dryRun) categories = await api.getCategories();

  const catIdByKey = new Map(
    categories.map((c) => [`${c.group_id}|${c.name.toLowerCase()}`, c.id]),
  );
  let nieuweCategorieen = 0;
  for (const groep of plan.categorieen) {
    const groupId = groupIdByName.get(groep.groep.toLowerCase());
    for (const sub of groep.subcategorieen) {
      const key = `${groupId}|${sub.toLowerCase()}`;
      if (catIdByKey.has(key)) continue;
      nieuweCategorieen += 1;
      if (dryRun) continue;
      const id = await api.createCategory({
        name: sub,
        group_id: groupId,
        is_income: groep.groep === 'Inkomen',
        hidden: false,
      });
      catIdByKey.set(key, id);
    }
  }
  if (!dryRun) categories = await api.getCategories();
  const catLookup = new Map(
    categories.map((c) => [`${c.group_id}|${c.name.toLowerCase()}`, c.id]),
  );
  log(`categoriegroepen: ${nieuweGroepen} nieuw | subcategorieen: ${nieuweCategorieen} nieuw`);

  // 3. Categorie per transactie.
  let bijgewerkt = 0;
  const mislukt = [];
  for (const trans of plan.transacties) {
    const groupId = groupIdByName.get(trans.groep.toLowerCase());
    const categoryId = dryRun
      ? `dry:${trans.groep}/${trans.subcategorie}`
      : catLookup.get(`${groupId}|${trans.subcategorie.toLowerCase()}`);
    if (!categoryId) {
      mislukt.push(`${trans.groep}/${trans.subcategorie}`);
      continue;
    }
    bijgewerkt += 1;
    if (!dryRun) await api.updateTransaction(trans.id, { category: categoryId });
  }
  log(`transacties gecategoriseerd: ${bijgewerkt}${dryRun ? ' (dry-run)' : ''}`);
  if (mislukt.length) log(`  categorie niet gevonden: ${[...new Set(mislukt)].join(', ')}`);

  // 4. Openingssaldo corrigeren. Alleen wanneer er nog geen CSV-historie in
  //    het budget zit. Zodra importeer_historie.mjs heeft gedraaid, is het
  //    echte beginsaldo daar gezet en moet dit er niet meer tussenkomen.
  const hoofd = accounts.find((a) => a.name === 'Hoofdrekening');
  const alleHoofd = hoofd
    ? await api.getTransactions(hoofd.id, '2000-01-01', '2100-01-01')
    : [];
  const heeftHistorie = alleHoofd.some((t) => t.date < '2026-06-29'
    && !t.starting_balance_flag);
  const opening = plan.openingsbalans;
  if (opening?.transaction_id && opening.doel != null) {
    if (heeftHistorie) {
      log('openingssaldo: overgeslagen, CSV-historie is aanwezig');
    } else {
      log(`openingssaldo: ${opening.huidig} -> ${opening.doel}`);
      if (!dryRun) {
        await api.updateTransaction(opening.transaction_id,
          { amount: Math.round(opening.doel * 100) });
      }
    }
  }

  // 5. Regels voor nieuwe transacties.
  // Eerder geplaatste regels uit deze set vervangen, zodat het plan leidend is.
  const planPatronen = new Set(plan.regels.map((r) => r.patroon.toLowerCase()));
  const bestaande = await api.getRules();
  let verwijderd = 0;
  for (const regel of bestaande) {
    const waarden = (regel.conditions ?? []).map((c) => String(c.value ?? '').toLowerCase());
    if (!waarden.some((w) => planPatronen.has(w))) continue;
    verwijderd += 1;
    if (!dryRun) await api.deleteRule(regel.id);
  }
  if (verwijderd) log(`oude regels vervangen: ${verwijderd}`);
  const bekend = new Set();
  let nieuweRegels = 0;
  let zonderVeld = 0;
  for (const regel of plan.regels) {
    if (bekend.has(regel.patroon)) continue;
    if (regel.veld === 'geen') {
      zonderVeld += 1;
      continue;
    }
    const groupId = groupIdByName.get(regel.groep.toLowerCase());
    const categoryId = dryRun
      ? `dry:${regel.groep}/${regel.subcategorie}`
      : catLookup.get(`${groupId}|${regel.subcategorie.toLowerCase()}`);
    if (!categoryId) continue;
    nieuweRegels += 1;
    if (dryRun) continue;
    // Een regel met richting Af of Bij krijgt een bedragconditie, zodat een
    // inkomende teruggaaf niet de uitgaande regel pakt (en omgekeerd).
    const condities = [{
      field: regel.veld,
      op: 'matches',
      value: regel.patroon,
      type: 'string',
    }];
    if (regel.richting === 'Af') {
      condities.push({
        field: 'amount', op: 'gt', value: 0, type: 'number', options: { outflow: true },
      });
    } else if (regel.richting === 'Bij') {
      condities.push({
        field: 'amount', op: 'gt', value: 0, type: 'number', options: { inflow: true },
      });
    }
    await api.createRule({
      stage: regel.stage ?? null,
      conditionsOp: 'and',
      conditions: condities,
      actions: [{ op: 'set', field: 'category', value: categoryId, type: 'id' }],
    });
  }
  log(`regels toegevoegd: ${nieuweRegels}${dryRun ? ' (dry-run)' : ''}`
    + (zonderVeld ? ` | zonder matchveld: ${zonderVeld}` : ''));

  if (!dryRun) {
    await api.sync();
    log('gesynchroniseerd.');
  }
} finally {
  await api.shutdown();
}
