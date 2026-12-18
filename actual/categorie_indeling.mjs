/**
 * Zet de categorieboom op de definitieve indeling.
 *
 * Waarom: categorieboom.mjs voegde 16 oude groepen samen tot 5. Daarbij
 * belandde een aantal posten in de verkeerde groep. Voor 2026 (jan-sep):
 *
 *   Noodzakelijke uitgaven  bevatte posten die geen consumptie waren
 *                           (leningen, contant opnemen, pensioeninleg)
 *   Reserveringen           bevatte posten die geen vermogensopbouw waren
 *                           (prop fee, tradingkosten)
 *   Schuldverplichtingen    had geen enkele echte schuld
 *
 * De scheidslijn is nu "raakt dit mijn vermogen of niet". Groepen:
 *   Noodzakelijke uitgaven  wonen, eten, vervoer, zorg, verzekering
 *   Vrije besteding         fun, uit eten, kleding, software
 *   Vermogensopbouw         pensioen, beleggen, crypto, spaarpotten
 *   Schuld                  leningen, studieschuld, achteraf betalen, rente
 *   Trading & risico        prop fee, trading tools, marktdata
 *
 * Alleen group_id en groepsnaam veranderen. Categorie-id's blijven gelijk, dus
 * elke transactie, elke regel en elke koppeling blijft intact.
 *
 * Draai: node actual/categorie_indeling.mjs
 * Droog: ACTUAL_DRY_RUN=1 node actual/categorie_indeling.mjs
 */
import api from '@actual-app/api';
import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';

const dryRun = process.env.ACTUAL_DRY_RUN === '1';

// Nieuwe groepsnaam -> de bestaande groep die daarvoor hernoemd wordt.
const HERNOEM_GROEP = [
  { naam: 'Vermogensopbouw', vanaf: 'Reserveringen & vermogensopbouw' },
  { naam: 'Schuld', vanaf: 'Schuldverplichtingen' },
];

// Groepen die nog niet bestaan en aangemaakt worden.
const NIEUWE_GROEPEN = [
  { naam: 'Trading & risico', toelichting: 'Prop fees, trading tools en marktdata. Risicokapitaal, geen vermogensopbouw.' },
];

// Categorienaam -> doelgroep. Alleen wat echt moet verschuiven.
const NAAR_GROEP = {
  // Echte schulden stonden bij de vaste lasten.
  Lening: 'Schuld',
  Studieschuld: 'Schuld',
  'Achteraf betalen': 'Schuld',
  // De interne spaaroverboeking hoort bij vermogensopbouw, niet bij schuld.
  Sparen: 'Vermogensopbouw',
  // Brand New Day is pensioeninleg: een balansmutatie, geen leefkost.
  Vermogensopbouw: 'Vermogensopbouw',
  // Risicokosten van prop firms zijn geen vermogensopbouw.
  'Prop fee': 'Trading & risico',
  'Trading tool': 'Trading & risico',
  Broker: 'Trading & risico',
  Marktdata: 'Trading & risico',
};

// Categorieen die naast een groep ook een nieuwe naam krijgen, omdat de oude
// naam niet meer past of dezelfde naam als hun groep zou dragen.
const HERNOEM_CATEGORIE = {
  Vermogensopbouw: 'Pensioen',
};

await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  let groups = await api.getCategoryGroups();
  let categories = await api.getCategories();
  const inkomendVoor = groups.filter((g) => g.is_income).length;

  console.log(`groepen nu: ${groups.length} | categorieen: ${categories.length}`
    + ` | inkomstengroepen: ${inkomendVoor}`);
  if (inkomendVoor !== 1) {
    throw new Error(
      `Verwacht precies 1 inkomstengroep, gevonden ${inkomendVoor}. `
      + 'Herstel eerst uit een backup.',
    );
  }

  // 1. Groepen hernoemen.
  for (const { naam, vanaf } of HERNOEM_GROEP) {
    const bestaand = groups.find((g) => g.name === naam);
    if (bestaand) {
      console.log(`  groep bestaat al: ${naam}`);
      continue;
    }
    const bron = groups.find((g) => g.name === vanaf);
    if (!bron) {
      throw new Error(`Geen groep om "${naam}" van te maken (zocht "${vanaf}").`);
    }
    console.log(`  ${dryRun ? '[droog] ' : ''}groep: ${vanaf} -> ${naam}`);
    if (!dryRun) {
      await api.updateCategoryGroup(bron.id, {
        name: naam,
        is_income: bron.is_income,
        hidden: bron.hidden,
      });
    }
  }

  // 2. Ontbrekende groepen aanmaken.
  for (const { naam, toelichting } of NIEUWE_GROEPEN) {
    if (groups.some((g) => g.name === naam)) {
      console.log(`  groep bestaat al: ${naam}`);
      continue;
    }
    console.log(`  ${dryRun ? '[droog] ' : ''}groep aanmaken: ${naam} (${toelichting})`);
    if (!dryRun) {
      await api.createCategoryGroup({ name: naam, is_income: false, hidden: false });
    }
  }

  if (!dryRun) {
    groups = await api.getCategoryGroups();
    categories = await api.getCategories();
  }

  // 3. Categorieen naar hun doelgroep. Alleen group_id verandert.
  // In een droge run zijn stap 1 en 2 overgeslagen, dus vul de nieuwe namen
  // zelf in zodat de controle hieronder hetzelfde pad loopt als de echte run.
  const groepId = new Map(groups.map((g) => [g.name, g.id]));
  for (const { naam } of HERNOEM_GROEP) {
    if (!groepId.has(naam)) groepId.set(naam, `droog:${naam}`);
  }
  for (const { naam } of NIEUWE_GROEPEN) {
    if (!groepId.has(naam)) groepId.set(naam, `droog:${naam}`);
  }
  const ontbrekend = [...new Set(Object.values(NAAR_GROEP))].filter((n) => !groepId.has(n));
  if (ontbrekend.length) {
    throw new Error(`Doelgroep ontbreekt: ${ontbrekend.join(', ')}`);
  }

  let verplaatst = 0;
  const perGroep = new Map();
  const nietGevonden = [];
  const gevonden = new Set();
  for (const [naam, doelNaam] of Object.entries(NAAR_GROEP)) {
    const categorieen = categories.filter((c) => c.name === naam);
    if (!categorieen.length) {
      nietGevonden.push(naam);
      continue;
    }
    gevonden.add(naam);
    for (const categorie of categorieen) {
      const nieuweNaam = HERNOEM_CATEGORIE[categorie.name] ?? categorie.name;
      if (categorie.group_id === groepId.get(doelNaam) && nieuweNaam === categorie.name) continue;
      const van = groups.find((g) => g.id === categorie.group_id)?.name ?? '?';
      console.log(
        `  ${dryRun ? '[droog] ' : ''}${categorie.name}: ${van} -> ${doelNaam}`
        + (nieuweNaam === categorie.name ? '' : ` (naam -> ${nieuweNaam})`),
      );
      if (!dryRun) {
        await api.updateCategory(categorie.id, {
          name: nieuweNaam,
          group_id: groepId.get(doelNaam),
          is_income: categorie.is_income,
          hidden: categorie.hidden,
        });
      }
      perGroep.set(doelNaam, (perGroep.get(doelNaam) ?? 0) + 1);
      verplaatst += 1;
    }
  }
  console.log();
  console.log(`te verplaatsen: ${verplaatst}`);
  for (const [naam, aantal] of perGroep) console.log(`  -> ${naam}: ${aantal}`);
  if (nietGevonden.length) {
    console.log(`  let op, categorie niet gevonden: ${nietGevonden.join(', ')}`);
  }

  // 4. Controleren: geen dubbele naam binnen een groep, geen lege restgroep.
  if (!dryRun) {
    await api.sync();
    const na = await api.getCategoryGroups();
    const catNa = await api.getCategories();
    const dubbel = new Map();
    for (const c of catNa) {
      const sleutel = `${c.group_id}|${c.name}`;
      dubbel.set(sleutel, (dubbel.get(sleutel) ?? 0) + 1);
    }
    const namenDubbel = [...dubbel.entries()].filter(([, n]) => n > 1);
    const inkomend = na.filter((g) => g.is_income).length;

    console.log();
    console.log(`groepen na: ${na.length} | categorieen na: ${catNa.length}`);
    console.log(`inkomstengroepen: ${inkomend}${inkomend === 1 ? '' : ' <- STOP'}`);
    for (const groep of na.filter((g) => !g.is_income)) {
      const leden = catNa.filter((c) => c.group_id === groep.id);
      console.log(`  ${groep.name.padEnd(26)} ${String(leden.length).padStart(3)} subcategorieen`);
    }
    console.log(`dubbele categorienamen: ${namenDubbel.length}${namenDubbel.length ? ' <- STOP' : ''}`);
    if (inkomend !== 1 || namenDubbel.length) process.exitCode = 1;
  } else {
    console.log('\nDROGE RUN: niets gewijzigd.');
  }
} finally {
  try {
    await api.shutdown();
  } catch (error) {
    console.warn(`afsluiten mislukte: ${error.message}`);
  }
}
