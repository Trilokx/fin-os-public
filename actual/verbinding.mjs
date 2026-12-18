/**
 * Opent de administratie voor een onderhoudsscript: live of op een kopie.
 *
 *   node actual/x.mjs                        live, alleen lezen (rapport)
 *   FINOS_SCHRIJVEN=1 node actual/x.mjs      live, schrijft
 *   node actual/x.mjs --kopie <dataDir> <map>  losgekoppelde kopie, schrijft
 *
 * Een kopie wordt geopend zonder serverURL; haal uit de metadata.json van de
 * kopie ook cloudFileId en groupId weg, dan kan hij fysiek niet
 * synchroniseren met de echte administratie.
 */
import api from '@actual-app/api';

import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';

export async function open(argv = process.argv.slice(2)) {
  const kopie = argv[0] === '--kopie' ? { dataDir: argv[1], map: argv[2] } : null;
  let client;
  if (kopie) {
    if (!kopie.dataDir || !kopie.map) throw new Error('Gebruik: --kopie <dataDir> <budgetmap>');
    client = await api.init({ dataDir: kopie.dataDir });
    await api.loadBudget(kopie.map);
  } else {
    client = await api.init({ serverURL, sessionToken, dataDir });
    await api.downloadBudget(budgetId);
  }
  // client.send roept een handler direct aan en wacht tot hij klaar is.
  // api.updateTransaction doet dat niet: Actual's api/transaction-update
  // start de batch-update zonder erop te wachten, waardoor de
  // overboekingslogica kan worden afgebroken (zie koppel_eigen_overboekingen).
  return { api, client, kopie: kopie != null, schrijven: kopie != null || process.env.FINOS_SCHRIJVEN === '1' };
}

/** Alle regels (ook splitsingsdelen) per id, en het saldo per rekening. */
export async function laadAlles(sinds = '1900-01-01') {
  const accounts = await api.getAccounts();
  const regels = new Map();
  for (const rekening of accounts) {
    for (const t of await api.getTransactions(rekening.id, sinds, '2100-12-31')) {
      regels.set(t.id, t);
      for (const kind of t.subtransactions ?? []) regels.set(kind.id, kind);
    }
  }
  const saldi = new Map();
  for (const t of regels.values()) {
    if (t.is_parent) continue;
    saldi.set(t.account, (saldi.get(t.account) ?? 0) + t.amount);
  }
  return { accounts, regels, saldi };
}

export const dagenTussen = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
