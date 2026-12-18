/**
 * Laat spaaroverboekingen automatisch naar de juiste pot-rekening lopen.
 *
 * Waarom: ING deelt spaarrekeningen niet via PSD2, dus een pot-rekening krijgt
 * nooit eigen bankdata. De overboeking staat wel op de betaalrekening met het
 * rekeningnummer in de omschrijving. Door de payee van die regel op de
 * transfer-payee van de pot te zetten, maakt Actual de tegenpost op de
 * pot-rekening aan. Daarna klopt de potstand zonder handwerk.
 *
 * VEILIGHEIDSREGEL: alleen overboekingen NA de laatste CSV-datum. Binnen de
 * CSV-periode staat de tegenpost al op de pot-rekening; daar iets bijzetten
 * veroorzaakt dubbeltelling.
 *
 * Idempotent: een regel die al een transfer_id heeft wordt overgeslagen.
 *
 * Draai: node actual/koppel_spaarpotten.mjs
 * Droog: ACTUAL_DRY_RUN=1 node actual/koppel_spaarpotten.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import api from '@actual-app/api';
import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';
const dryRun = process.env.ACTUAL_DRY_RUN === '1';

// Laatste datum die de spaarrekening-export dekte. Alles daarna heeft nog geen
// tegenpost op de pot-rekening en mag gekoppeld worden.
//
// Let op: de API geeft datums als 'YYYY-MM-DD'-tekst terug. Vergelijk dus als
// tekst. Number() zou NaN geven en dan wordt de grens genegeerd, waardoor ook
// de historie wordt gekoppeld en de potstanden dubbel gaan tellen.
const CSV_EINDE = process.env.FINOS_CSV_EINDE?.trim() || '2026-09-14';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Lees een puntskomma-CSV uit config/ (of config/voorbeeld/). De bestanden
// bevatten persoonlijke gegevens en staan buiten Git; alleen het voorbeeld staat erin.
function leesCsv(pad) {
  const tekst = fs.readFileSync(pad, 'utf8').replace(/^\uFEFF/, '');
  const regels = tekst.split(/\r?\n/).filter((regel) => regel.trim());
  if (!regels.length) return [];
  const koppen = regels[0].split(';').map((k) => k.trim());
  return regels.slice(1).map((regel) => {
    const velden = regel.split(';');
    return Object.fromEntries(koppen.map((k, i) => [k, (velden[i] ?? '').trim()]));
  });
}

function normaliseerNummer(waarde) {
  return String(waarde ?? '').replace(/\s+/g, '').replace(/-/g, '').toUpperCase();
}

const potBestand = path.join(repoRoot, 'config', 'potten.csv');
const potRijen = fs.existsSync(potBestand) ? leesCsv(potBestand) : [];
const POT_NUMMERS = Object.fromEntries(
  potRijen
    .map((rij) => [rij.pot, normaliseerNummer(rij.fysieke_rekening)])
    .filter(([naam, nummer]) => naam && nummer),
);

const rekeningBestand = path.join(repoRoot, 'config', 'rekeningen.csv');
const rekeningRijen = fs.existsSync(rekeningBestand) ? leesCsv(rekeningBestand) : [];
const betaalNamen = rekeningRijen
  .filter((rij) => (rij.soort ?? '').toLowerCase() === 'betaal')
  .map((rij) => rij.naam)
  .filter(Boolean);

if (!Object.keys(POT_NUMMERS).length) {
  console.log('Geen potten met een fysieke rekening in config/potten.csv; niets te koppelen.');
  process.exit(0);
}

const NUMMER_PATROON = /([A-Za-z])\s?(\d{3})-?(\d{5})/;

await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  const accounts = await api.getAccounts();
  const payees = await api.getPayees();

  const perNummer = new Map();
  for (const [naam, nummer] of Object.entries(POT_NUMMERS)) {
    const rekening = accounts.find((a) => a.name === naam);
    const payee = rekening
      ? payees.find((p) => p.transfer_acct === rekening.id)
      : null;
    if (!rekening || !payee) {
      console.log(`  LET OP: geen pot of transfer-payee voor '${naam}'.`);
      continue;
    }
    perNummer.set(nummer, { naam, payee });
  }

  const betaal = accounts.filter(
    (a) => !a.closed && (betaalNamen.length
      ? betaalNamen.includes(a.name)
      : (a.name === 'Hoofdrekening' || a.name === '2e Betaalrekening')),
  );

  let gekoppeld = 0;
  let alGekoppeld = 0;
  let voorCsv = 0;
  let onbekend = 0;

  for (const rekening of betaal) {
    const rijen = await api.getTransactions(rekening.id, '2000-01-01', '2100-01-01');
    for (const t of rijen) {
      const tekst = `${t.imported_payee ?? ''} ${t.notes ?? ''} ${t.description ?? ''}`;
      if (!/oranje\s*spaarrekening/i.test(tekst)) continue;

      const m = tekst.match(NUMMER_PATROON);
      const doel = m ? perNummer.get(`${m[1].toUpperCase()}${m[2]}${m[3]}`) : null;
      if (!doel) {
        onbekend += 1;
        continue;
      }
      if (String(t.date) <= CSV_EINDE) {
        voorCsv += 1;
        continue;
      }
      if (t.transfer_id) {
        alGekoppeld += 1;
        continue;
      }

      console.log(
        `  ${dryRun ? '[droog] ' : ''}${t.date} ${(t.amount / 100).toFixed(2).padStart(9)} `
        + `-> ${doel.naam}`,
      );
      if (!dryRun) {
        // Geen categorie: een transfer hoort niet in het budget te vallen.
        // Geen transfer_id: Actual maakt de tegenpost zelf aan.
        await api.updateTransaction(t.id, {
          payee: doel.payee.id,
          category: null,
        });
      }
      gekoppeld += 1;
    }
  }

  if (!dryRun && gekoppeld) await api.sync();

  console.log(`\n${dryRun ? 'DROOG' : 'GEKOPPELD'}: ${gekoppeld}`);
  console.log(
    `al gekoppeld: ${alGekoppeld} | binnen CSV-periode (overgeslagen): ${voorCsv} `
    + `| nummer zonder pot: ${onbekend}`,
  );
} finally {
  await api.shutdown();
}
