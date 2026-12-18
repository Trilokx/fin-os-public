import api from '@actual-app/api';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultOutFile = path.resolve(scriptDir, '..', '_audit', 'actual-tx.json');
const outFile = process.env.ACTUAL_EXPORT?.trim() || defaultOutFile;

await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  const accounts = await api.getAccounts();
  const payees = await api.getPayees();
  const categories = await api.getCategories();
  const categoryGroups = await api.getCategoryGroups();
  const rules = await api.getRules();
  const txs = [];
  for (const account of accounts) {
    const rows = await api.getTransactions(account.id, '2020-01-01', '2030-01-01');
    for (const row of rows) {
      txs.push({ ...row, accountName: account.name });
    }
  }
  const payload = { accounts, payees, categories, categoryGroups, rules, transactions: txs };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 1));
  console.log(`accounts=${accounts.length} payees=${payees.length} transactions=${txs.length}`);
  console.log(`geschreven: ${outFile}`);
} finally {
  await api.shutdown();
}
