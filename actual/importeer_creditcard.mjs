/**
 * Zet de creditcard als aparte rekening in Actual en laadt de volledige
 * kaarthistorie.
 *
 * Waarom een aparte rekening: de kaartuitgaven staan niet op de
 * betaalrekening. Daar staat alleen de aflossing. Zonder aparte rekening
 * verdwijnen de losse uitgaven uit het zicht.

 * Twee kaarten (2124 en 4498) horen bij dezelfde creditcardrekening; ze
 * komen daarom in een rekening terecht. De regels met een leeg kaartnummer
 * zijn de aflossingen en correcties.
 *
 * Draai eerst: py tools/actual_plan.py
 * Droog oefenen: ACTUAL_DRY_RUN=1 node importeer_creditcard.mjs
 */
import api from '@actual-app/api';
import fs from 'node:fs';

const serverURL = process.env.ACTUAL_SERVER_URL?.trim() || 'https://localhost:5006';
const sessionToken = process.env.ACTUAL_SESSION_TOKEN?.trim();
const budgetId = process.env.ACTUAL_BUDGET_ID?.trim() || '73d6c33d-25bc-4582-bcef-878f96469268';
const dataDir = process.env.ACTUAL_DATA_DIR?.trim() || 'actual/.actual-api-cache';
const csvPad = process.env.FINOS_CC_CSV?.trim();
if (!csvPad) {
  console.error('Zet FINOS_CC_CSV op het pad van de creditcard-export (ING, puntkomma-CSV).');
  process.exit(2);
}
const rekeningNaam = process.env.FINOS_CC_NAAM?.trim() || 'Creditcard';
const dryRun = process.env.ACTUAL_DRY_RUN === '1';

function leesCsv(pad) {
  const tekst = fs.readFileSync(pad, 'utf8').replace(/^\uFEFF/, '');
  const regels = tekst.split(/\r?\n/).filter((r) => r.trim());
  const koppen = regels[0].split(';').map((k) => k.replace(/^"|"$/g, '').trim());
  return regels.slice(1).map((regel) => {
    const velden = [];
    let huidig = '';
    let inQuotes = false;
    for (const teken of regel) {
      if (teken === '"') inQuotes = !inQuotes;
      else if (teken === ';' && !inQuotes) { velden.push(huidig); huidig = ''; }
      else huidig += teken;
    }
    velden.push(huidig);
    return Object.fromEntries(koppen.map((k, i) => [k, (velden[i] ?? '').trim()]));
  });
}

const naarCenten = (bedrag, richting) => {
  const waarde = Math.round(Number(bedrag.replace(/\./g, '').replace(',', '.')) * 100);
  return richting === 'Af' ? -waarde : waarde;
};

const rijen = leesCsv(csvPad);
console.log(`CSV: ${rijen.length} regels, ${rijen[rijen.length - 1].Datum} `
  + `t/m ${rijen[0].Datum}`);

const transacties = rijen.map((r) => ({
  date: r.Datum,
  amount: naarCenten(r['Bedrag (EUR)'], r['Af Bij']),
  imported_payee: r['Naam / Omschrijving'],
  notes: `${r.Mededelingen ?? ''}`.trim(),
  // Uniek per regel: twee identieke aankopen op dezelfde dag blijven zo apart.
  imported_id: `cc-${r.Datum}-${r['Bedrag (EUR)']}-${r['Af Bij']}-`
    + `${(r['Naam / Omschrijving'] || '').slice(0, 24)}-${r['Mutatiesoort']}`,
  cleared: true,
}));
console.log(`som: ${(transacties.reduce((s, t) => s + t.amount, 0) / 100).toFixed(2)}`);

const client = await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  let accounts = await api.getAccounts();
  let rekening = accounts.find((a) => a.name === rekeningNaam);
  if (!rekening) {
    console.log(`rekening "${rekeningNaam}" aanmaken`);
    if (!dryRun) {
      const id = await api.createAccount({ name: rekeningNaam, offbudget: false }, 0);
      accounts = await api.getAccounts();
      rekening = accounts.find((a) => a.id === id) ?? { id, name: rekeningNaam };
    } else {
      rekening = { id: 'dry', name: rekeningNaam };
    }
  } else {
    console.log(`rekening "${rekeningNaam}" bestaat al: ${rekening.id.slice(0, 8)}`);
  }

  const bestaand = dryRun ? [] : await api.getTransactions(rekening.id, '2000-01-01', '2100-01-01');
  const alAanwezig = new Set(bestaand.map((t) => t.imported_id).filter(Boolean));
  const kandidaat = transacties.filter((t) => !alAanwezig.has(t.imported_id));

  // Aflossingen die al als overboeking op de kaart staan, aangemaakt vanaf de
  // bankkant door koppel_eigen_overboekingen.mjs, niet nog eens importeren.
  // Het bestaande tegenstuk krijgt het imported_id van de CSV-regel, zodat
  // het bij een volgende import ook herkend wordt. Kaart- en bankdatum kunnen
  // een paar dagen verschillen.
  const vrij = bestaand.filter((t) => t.transfer_id && !t.imported_id && t.amount > 0);
  const claims = [];
  const nieuw = [];
  for (const t of kandidaat) {
    const i = t.amount > 0
      ? vrij.findIndex((x) => x.amount === t.amount
        && Math.abs(Date.parse(x.date) - Date.parse(t.date)) <= 7 * 86400000)
      : -1;
    if (i >= 0) {
      claims.push({ id: vrij[i].id, imported_id: t.imported_id });
      vrij.splice(i, 1);
    } else {
      nieuw.push(t);
    }
  }
  console.log(`nieuw te importeren: ${nieuw.length}, al als overboeking aanwezig: ${claims.length} `
    + `(overgeslagen: ${transacties.length - kandidaat.length})`);

  if (!dryRun && claims.length) {
    // Direct via de handler en zonder overboekingslogica: alleen het id erbij.
    await client.send('transactions-batch-update', { updated: claims, runTransfers: false });
  }

  if (!dryRun && nieuw.length) {
    // In blokken, zodat een lange import niet afbreekt.
    for (let i = 0; i < nieuw.length; i += 200) {
      await api.addTransactions(rekening.id, nieuw.slice(i, i + 200),
        { runTransfers: false });
    }
    await api.sync();
    console.log('gesynchroniseerd.');
  }
} finally {
  await api.shutdown();
}
