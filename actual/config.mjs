/**
 * Laadt actual/.env in process.env en geeft de instellingen terug.
 *
 * Waarom: de scripts worden vanuit de repository-root gestart, terwijl de
 * configuratie in actual/.env staat. Zonder deze stap mist het sessietoken en
 * weigert Actual met 'token-expired'. Eén loader voorkomt dat elk script zijn
 * eigen variant heeft.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pad = new URL('.env', import.meta.url);
if (fs.existsSync(pad)) {
  for (const regel of fs.readFileSync(pad, 'utf8').split(/\r?\n/)) {
    const schoon = regel.trim();
    if (!schoon || schoon.startsWith('#')) continue;
    const [sleutel, ...rest] = schoon.split('=');
    const naam = sleutel.trim();
    if (!naam || !rest.length) continue;
    const waarde = rest.join('=').trim();
    // Bestaande omgevingsvariabelen niet overschrijven, zodat een expliciete
    // override op de opdrachtregel blijft werken.
    if (!process.env[naam]) process.env[naam] = waarde;
  }
}

export const serverURL = process.env.ACTUAL_SERVER_URL?.trim()
  || 'https://localhost:5006';
export const sessionToken = process.env.ACTUAL_SESSION_TOKEN?.trim();
const budgetIdWaarde = process.env.ACTUAL_BUDGET_ID?.trim();
if (!budgetIdWaarde) {
  throw new Error('Ontbrekende omgevingsvariabele: ACTUAL_BUDGET_ID (zet deze in actual/.env).');
}
export const budgetId = budgetIdWaarde;
// Het plan staat in _audit/ naast de repository, niet in actual/. Resolve hem
// vanaf dit bestand, zodat 'py tools/actual_plan.py && node actual/x.mjs'
// werkt vanuit de repository-root zonder eerst te cd'en.
export const planFile = process.env.ACTUAL_PLAN?.trim()
  || path.resolve(
    path.dirname(fileURLToPath(import.meta.url)), '..', '_audit', 'actual-plan.json',
  );
// Resolve altijd vanaf actual/: een relatieve ACTUAL_DATA_DIR veroorzaakt
// meerdere caches wanneer scripts vanuit verschillende mappen starten.
const dataDirWaarde = process.env.ACTUAL_DATA_DIR?.trim();
export const dataDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  dataDirWaarde?.match(/^[A-Za-z]:[\\/]/) || dataDirWaarde?.startsWith('\\\\')
    ? dataDirWaarde
    : path.basename(dataDirWaarde || '.actual-api-cache'),
);
