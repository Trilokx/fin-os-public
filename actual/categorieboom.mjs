/**
 * Brengt de categorieboom naar de vijf groepen uit het ontwerpplan.
 *
 * Werkwijze: bestaande groepen worden HERNOEMD en als doel gebruikt. Er wordt
 * dus geen enkele groep aangemaakt. Dat is bewust:
 *
 *   Actuals publieke API negeert is_income bij api/category-group-create. De
 *   handler geeft alleen name en hidden door, dus een nieuwe groep krijgt
 *   altijd is_income=0. Actual zoekt bij het laden van het budget een groep
 *   met is_income=1 en faalt zonder die groep met
 *   "Cannot read properties of undefined (reading 'id')". Het budget laadt dan
 *   helemaal niet meer.
 *
 * Door de bestaande groep 'Inkomen' te hernoemen blijft is_income=1 behouden.
 *
 * Categorieen worden alleen VERPLAATST. Hun id blijft gelijk, dus alle
 * historie en transactiekoppelingen blijven intact. Er wordt niets verwijderd
 * behalve groepen die daarna leeg zijn.
 *
 * Draai: node actual/categorieboom.mjs
 * Droog: ACTUAL_DRY_RUN=1 node actual/categorieboom.mjs
 */
import api from '@actual-app/api';
import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';
const dryRun = process.env.ACTUAL_DRY_RUN === '1';

// Samenvoegen brengt categorieen met dezelfde naam in een groep: 'Overig' 4x
// en 'Uitgaan' 2x. Elke regel en elk koppeling zoekt op (groep|naam), dus met
// een dubbele naam is niet te voorspellen welke van de twee wordt geraakt.
// Alleen de naam verandert; het id blijft, dus historie blijft intact.
// Het bewijs per id staat in de laatste kolom: de merchant die er feitelijk in zit.
const HERNOEM = [
  { id: '381bc806', naam: 'Overig tankstation', herkomst: 'Shell' },
  { id: 'a99b4451', naam: 'Overig vervoer', herkomst: 'YOU Venray' },
  { id: 'e4e15e92', naam: 'Overig wonen', herkomst: 'BlitZz graveerwerk' },
  { id: '39f05472', naam: 'Overig winkelen', herkomst: 'Westfield, Lacquemant, 2THELOO' },
  { id: 'f6d3f452', naam: 'Overig uitgaan', herkomst: 'Huqa shisha, Soju Bar' },
  { id: '464bddc4', naam: 'Bioscoop', herkomst: 'Kinepolis, Pathe' },
];

// Doelgroep -> de bestaande groep die we daarvoor hernoemen. De inkomengroep
// staat erbij zodat is_income=1 behouden blijft.
const DOEL = [
  { naam: 'Inkomsten', vanaf: 'Inkomen' },
  { naam: 'Noodzakelijke uitgaven', vanaf: 'Vaste lasten' },
  { naam: 'Vrije besteding', vanaf: 'Uit eten & uitgaan' },
  { naam: 'Reserveringen & vermogensopbouw', vanaf: 'Spaar/beleg' },
  { naam: 'Schuldverplichtingen', vanaf: 'Creditcardaflossing' },
];

// Bestaande groep -> doelgroep.
const NAAR_DOEL = {
  Inkomen: 'Inkomsten',
  'Vaste lasten': 'Noodzakelijke uitgaven',
  Boodschappen: 'Noodzakelijke uitgaven',
  Vervoer: 'Noodzakelijke uitgaven',
  'Wonen & huishouden': 'Noodzakelijke uitgaven',
  'Verzorging & gezondheid': 'Noodzakelijke uitgaven',
  'Cash opname': 'Noodzakelijke uitgaven',
  'Uit eten & uitgaan': 'Vrije besteding',
  Kleding: 'Vrije besteding',
  'Vrije tijd': 'Vrije besteding',
  'Tech & software': 'Vrije besteding',
  'Spaar/beleg': 'Reserveringen & vermogensopbouw',
  'Trading & beleggen': 'Reserveringen & vermogensopbouw',
  'Creditcardaflossing': 'Schuldverplichtingen',
  'Interne overboeking': 'Schuldverplichtingen',
  'Overig/onbekend': 'Schuldverplichtingen',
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

  // 1. Doelgroepen aanwijzen door bestaande groepen te hernoemen.
  const doelId = new Map();
  for (const { naam, vanaf } of DOEL) {
    const bestaand = groups.find((g) => g.name === naam);
    if (bestaand) {
      doelId.set(naam, bestaand.id);
      console.log(`  doel bestaat al: ${naam}`);
      continue;
    }
    const bron = groups.find((g) => g.name === vanaf);
    if (!bron) {
      throw new Error(`Geen bron om "${naam}" van te maken (zocht "${vanaf}").`);
    }
    doelId.set(naam, bron.id);
    console.log(`  ${dryRun ? '[droog] ' : ''}hernoemen: ${vanaf} -> ${naam}`);
    if (!dryRun) {
      await api.updateCategoryGroup(bron.id, {
        name: naam,
        is_income: bron.is_income,
        hidden: bron.hidden,
      });
    }
  }

  if (!dryRun) {
    groups = await api.getCategoryGroups();
    categories = await api.getCategories();
  }

  // 2. Categorieen verplaatsen. Alleen group_id verandert; het id blijft.
  const perDoel = new Map();
  let verplaatst = 0;
  for (const categorie of categories) {
    const oudeGroep = groups.find((g) => g.id === categorie.group_id);
    const nieuweNaam = NAAR_DOEL[oudeGroep?.name];
    if (!nieuweNaam) continue;
    const doel = doelId.get(nieuweNaam);
    if (!doel || doel === categorie.group_id) continue;
    perDoel.set(nieuweNaam, (perDoel.get(nieuweNaam) ?? 0) + 1);
    if (!dryRun) {
      await api.updateCategory(categorie.id, {
        group_id: doel,
        name: categorie.name,
        is_income: categorie.is_income,
        hidden: categorie.hidden,
      });
    }
    verplaatst += 1;
  }

  console.log();
  console.log(`te verplaatsen: ${verplaatst}`);
  for (const { naam } of DOEL) {
    console.log(`  -> ${naam}: ${perDoel.get(naam) ?? 0}`);
  }

  // 2b. Dubbele namen uniek maken. Zonder deze stap pakt een regel op
  //     (groep|naam) willekeurig een van de twee categorieen.
  if (!dryRun) {
    categories = await api.getCategories();
  }
  let hernoemd = 0;
  for (const { id, naam, herkomst } of HERNOEM) {
    const categorie = categories.find((c) => c.id.startsWith(id));
    if (!categorie || categorie.name === naam) continue;
    hernoemd += 1;
    console.log(`  hernoemen: ${categorie.name} -> ${naam}  (${herkomst})`);
    if (!dryRun) {
      await api.updateCategory(categorie.id, {
        name: naam,
        group_id: categorie.group_id,
        is_income: categorie.is_income,
        hidden: categorie.hidden,
      });
    }
  }
  if (!hernoemd) console.log('  geen dubbele namen te hernoemen');

  // 3. Lege restgroepen opruimen.
  let opgeruimd = 0;
  if (!dryRun) {
    groups = await api.getCategoryGroups();
    categories = await api.getCategories();
    const doelNamen = DOEL.map((d) => d.naam);
    for (const groep of groups) {
      if (doelNamen.includes(groep.name)) continue;
      if (categories.some((c) => c.group_id === groep.id)) {
        console.log(`  laat staan (nog gevuld): ${groep.name}`);
        continue;
      }
      try {
        await api.deleteCategoryGroup(groep.id);
        opgeruimd += 1;
      } catch (error) {
        console.log(`  niet verwijderd (${groep.name}): ${error.message}`);
      }
    }
  }

  if (!dryRun) {
    await api.sync();
    const na = await api.getCategoryGroups();
    const catNa = await api.getCategories();
    console.log();
    console.log(`groepen na: ${na.length} | categorieen na: ${catNa.length}`);

    const inkomend = na.filter((g) => g.is_income).length;
    if (inkomend !== 1) {
      console.error(`\nSTOP: ${inkomend} inkomstengroepen, verwacht 1.`);
      process.exitCode = 1;
    } else {
      console.log('inkomstengroep: precies 1 (is_income=1)');
    }
    for (const { naam } of DOEL) {
      const groep = na.find((g) => g.name === naam);
      const aantal = groep ? catNa.filter((c) => c.group_id === groep.id).length : 0;
      console.log(`  ${naam.padEnd(32)} ${String(aantal).padStart(3)} subcategorieen`);
    }
    const dubbel = new Map();
    for (const c of catNa) {
      const sleutel = `${c.group_id}|${c.name}`;
      dubbel.set(sleutel, (dubbel.get(sleutel) ?? 0) + 1);
    }
    const namenDubbel = [...dubbel.entries()].filter(([, n]) => n > 1);
    console.log(`dubbele categorienamen: ${namenDubbel.length}${namenDubbel.length ? ' <- STOP' : ''}`);
    if (namenDubbel.length) process.exitCode = 1;
    console.log(`opgeruimde lege groepen: ${opgeruimd}`);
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
