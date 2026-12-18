import api from '@actual-app/api';
import {
  budgetId,
  dataDir,
  serverURL,
  sessionToken,
} from './config.mjs';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Ontbrekende omgevingsvariabele: ${name}`);
  }
  return value;
}

async function main() {
  // Een sessietoken werkt zonder wachtwoord en is de aanbevolen route voor de
  // geplande taak; ACTUAL_PASSWORD blijft werken voor een handmatige run.
  const password = sessionToken ? null : required('ACTUAL_PASSWORD');
  const encryptionPassword = process.env.ACTUAL_ENCRYPTION_PASSWORD?.trim();

  const handle = await api.init({
    serverURL,
    ...(sessionToken ? { sessionToken } : { password }),
    dataDir,
  });

  try {
    await api.downloadBudget(budgetId,
      encryptionPassword ? { password: encryptionPassword } : undefined);

    const resultaat = await api.aqlQuery(
      handle.q('accounts').select([
        'id',
        'name',
        'closed',
        'account_id',
        'account_sync_source',
      ]),
    );
    const accounts = resultaat.data;
    const linkedAccounts = accounts.filter(
      account => !account.closed && account.account_id && account.account_sync_source,
    );
    const manualAccounts = accounts.filter(
      account => !account.closed && !(account.account_id && account.account_sync_source),
    );
    if (linkedAccounts.length === 0) {
      throw new Error('Geen open Actual-accounts gevonden om te synchroniseren.');
    }

    const mislukt = [];
    for (const account of linkedAccounts) {
      console.log(`Bank-sync: ${account.name}`);
      // Eén verlopen autorisatie mag de andere rekeningen niet blokkeren.
      // Per rekening afvangen, zodat de rest wel bijwerkt en de fout
      // zichtbaar blijft in de samenvatting.
      let error = null;
      for (let poging = 1; poging <= 3; poging += 1) {
        try {
          await api.runBankSync({ accountId: account.id });
          error = null;
          break;
        } catch (caught) {
          error = caught;
          if (poging < 3) {
            await new Promise(resolve => setTimeout(resolve, poging * 1000));
          }
        }
      }
      if (error) {
        const bericht = error instanceof Error ? error.message : String(error);
        mislukt.push(`${account.name}: ${bericht}`);
        console.error(`  MISLUKT na 3 pogingen: ${bericht}`);
      }
    }

    await api.sync();
    const gelukt = linkedAccounts.length - mislukt.length;
    console.log(
      `Bank-sync voltooid voor ${gelukt} van ${linkedAccounts.length} gekoppelde rekening(en).`,
    );
    console.log(
      `Overgeslagen: ${manualAccounts.length} handmatige/CSV-rekening(en): `
      + manualAccounts.map(account => account.name).join(', '),
    );
    if (mislukt.length) {
      console.error('\nMislukte rekeningen:');
      for (const regel of mislukt) console.error(`  ${regel}`);
      console.error('\nHerautoriseer de betreffende rekening in Actual onder Instellingen.');
      process.exitCode = 1;
    }
  } finally {
    await api.shutdown();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
