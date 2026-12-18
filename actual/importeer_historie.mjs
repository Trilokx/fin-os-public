/**
 * Laadt de ING-CSV-historie in Actual, voor de periode die de bank-sync niet
 * kan leveren.
 *
 * De bank-sync (Enable Banking / ING) geeft alleen de laatste 90 dagen.
 * Alles daarvoor komt uit de handmatige ING-export. Dit script:
 *  1. leest de export;
 *  2. neemt alleen de regels van VOOR de sync-grens;
 *  3. zet de bestaande openingsbalans op het echte beginsaldo;
 *  4. laat de bestaande regels de categorie bepalen.
 *
 * Draai eerst: py tools/actual_plan.py
 * Droog oefenen: ACTUAL_DRY_RUN=1 node importeer_historie.mjs
 */
import api from '@actual-app/api';
import fs from 'node:fs';
import {
  budgetId,
  dataDir,
  planFile,
  serverURL,
  sessionToken,
} from './config.mjs';

const csvPad = process.env.FINOS_CSV?.trim();
const grens = process.env.FINOS_GRENS?.trim() || '2026-06-29';
const openingssaldo = Number(process.env.FINOS_OPENINGSALDO);
if (!csvPad || !Number.isFinite(openingssaldo)) {
  console.error('Zet FINOS_CSV (pad van de ING-export) en FINOS_OPENINGSALDO (saldo vóór de eerste regel).');
  process.exit(2);
}
const dryRun = process.env.ACTUAL_DRY_RUN === '1';

const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));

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

const naarDatum = (compact) =>
  `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
const naarCenten = (bedrag, richting) => {
  const waarde = Math.round(Number(bedrag.replace(/\./g, '').replace(',', '.')) * 100);
  return richting === 'Af' ? -waarde : waarde;
};

const rijen = leesCsv(csvPad);
const ouder = rijen.filter((r) => naarDatum(r.Datum) < grens);
console.log(`CSV: ${rijen.length} regels | voor ${grens}: ${ouder.length}`);

const transacties = ouder.map((r) => ({
  date: naarDatum(r.Datum),
  amount: naarCenten(r['Bedrag (EUR)'], r['Af Bij']),
  imported_payee: r['Naam / Omschrijving'],
  notes: r.Mededelingen ?? '',
  imported_id: `csv-${r.Datum}-${r['Bedrag (EUR)']}-${r['Af Bij']}-${(r['Naam / Omschrijving'] || '').slice(0, 20)}`,
  cleared: true,
}));
const som = transacties.reduce((s, t) => s + t.amount, 0) / 100;
console.log(`som oudere regels: ${som.toFixed(2)}`);
console.log(`openingsbalans   : ${openingssaldo.toFixed(2)}`);
console.log(`saldo op ${grens}: ${(openingssaldo + som).toFixed(2)} (moet 2499.92 zijn)`);

await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  const accounts = await api.getAccounts();
  const account = accounts.find((a) => a.name === 'Hoofdrekening');
  const bestaand = await api.getTransactions(account.id, '2000-01-01', '2100-01-01');
  const alAanwezig = new Set(bestaand.map((t) => t.imported_id).filter(Boolean));
  const nieuw = transacties.filter((t) => !alAanwezig.has(t.imported_id));
  console.log(`\nnieuw te importeren: ${nieuw.length}`
    + ` (overgeslagen als al aanwezig: ${transacties.length - nieuw.length})`);

  if (!dryRun && nieuw.length) {
    // addTransactions laat de bestaande regels de categorie bepalen.
    await api.addTransactions(account.id, nieuw, { runTransfers: true });
  }

  // De synthetische openingsbalans van de koppeling vervangen door het echte
  // beginsaldo van de export, gedateerd voor de oudste CSV-regel.
  const opening = plan.openingsbalans?.transaction_id;
  if (opening) {
    const oudste = transacties.reduce((a, b) => (a.date < b.date ? a : b));
    const ankerDatum = new Date(Date.parse(oudste.date) - 86400000)
      .toISOString().slice(0, 10);
    console.log(`openingsbalans ${opening.slice(0, 8)} -> `
      + `${openingssaldo.toFixed(2)} op ${ankerDatum}`);
    if (!dryRun) {
      await api.updateTransaction(opening, {
        date: ankerDatum,
        amount: Math.round(openingssaldo * 100),
      });
    }
  }
  if (!dryRun) {
    await api.sync();
    console.log('gesynchroniseerd.');
  }
} finally {
  await api.shutdown();
}
