/**
 * Maakt per bron een eerlijke statusregel.
 *
 * Waarom: "server sync" en "bank bijgewerkt" zijn verschillende dingen. Een
 * rekening zonder koppeling mag nooit als succesvol gesynchroniseerd tellen,
 * en een verlopen toestemming moet zichtbaar zijn voordat er iets misgaat.
 *
 * Uitvoer: _audit/bronstatus.csv en een samenvatting op het scherm.
 * Wijzigt niets.
 *
 * Draai: node actual/bronstatus.mjs
 */
import api from '@actual-app/api';
import fs from 'node:fs';
import { budgetId, dataDir, serverURL, sessionToken } from './config.mjs';

const uitvoer = new URL('../_audit/bronstatus.csv', import.meta.url);
const vervalBestand = new URL('../config/enablebanking-sessies.csv', import.meta.url);

const BRON_NAAM = {
  enableBanking: 'Enable Banking (PSD2)',
  goCardless: 'GoCardless',
  simpleFin: 'SimpleFIN',
  pluggyai: 'Pluggy',
  akahu: 'Akahu',
};

const handle = await api.init({ serverURL, sessionToken, dataDir });
try {
  await api.downloadBudget(budgetId);
  const resultaat = await api.aqlQuery(
    handle.q('accounts').select([
      'id',
      'name',
      'account_id',
      'account_sync_source',
      'last_sync',
      'bank_sync_status',
    ]),
  );
  const accounts = resultaat.data;
  const vandaag = new Date();
  const vervalRegels = fs.readFileSync(vervalBestand, 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map(regel => {
      const [bron, accountId, sessionId, validUntil, verifiedAt] = regel.split(';');
      return { bron, accountId, sessionId, validUntil, verifiedAt };
    });
  const vervalPerAccount = new Map(
    vervalRegels.filter(regel => regel.accountId).map(regel => [regel.accountId, regel]),
  );

  const regels = [
    'rekening;bron;laatste_poging;laatste_succes;dekking_tot;status;fout;toestemmingsverval;vervalmelding;aandacht',
  ];
  let zonderBron = 0;
  let metFout = 0;

  for (const a of accounts) {
    const bron = a.account_sync_source
      ? (BRON_NAAM[a.account_sync_source] ?? a.account_sync_source)
      : (a.name === 'Creditcard' ? 'CSV-export' : 'handmatig/budget');
    const gekoppeld = Boolean(a.account_sync_source && a.account_id);
    const verval = vervalPerAccount.get(a.account_id);

    let laatste = null;
    if (a.last_sync) {
      const waarde = Number(a.last_sync);
      // last_sync is een unix-tijd in milliseconden.
      laatste = Number.isFinite(waarde) && waarde > 0
        ? new Date(waarde)
        : null;
    }

    const rijen = await api.getTransactions(a.id, '2000-01-01', '2100-01-01');
    const dekkingTot = rijen.reduce(
      (max, t) => (String(t.date) > max ? String(t.date) : max), '',
    );

    // Eerlijke status. Een rekening zonder koppeling kan nooit 'ok' zijn.
    let status;
    const aandacht = [];
    let fout = '';
    if (!gekoppeld) {
      status = 'niet gekoppeld';
      aandacht.push(`import via bestand (${rijen.length} regels)`);
    } else if (a.bank_sync_status === 'failed') {
      status = 'mislukt';
      metFout += 1;
      fout = 'laatste bank-sync mislukt';
      aandacht.push('laatste sync mislukte; controleer de autorisatie');
    } else if (!laatste) {
      status = 'onbekend';
      aandacht.push('nog nooit gesynchroniseerd');
    } else {
      const dagen = Math.floor((vandaag - laatste) / 86400000);
      status = dagen <= 1 ? 'ok' : 'verouderd';
      if (dagen > 1) aandacht.push(`${dagen} dagen oud`);
    }

    if (dekkingTot) {
      const dagenDekking = Math.floor(
        (vandaag - new Date(`${dekkingTot}T00:00:00Z`)) / 86400000,
      );
      if (dagenDekking > 3) {
        aandacht.push(`data tot ${dekkingTot} (${dagenDekking} dagen achter)`);
      }
    }
    let vervalMelding = '';
    if (gekoppeld && verval?.validUntil) {
      const vervalDatum = new Date(verval.validUntil);
      const dagen = Math.ceil((vervalDatum - vandaag) / 86400000);
      if (dagen < 0) {
        vervalMelding = 'toestemming verlopen';
        aandacht.push('toestemming verlopen');
      } else if (dagen <= 1) {
        vervalMelding = 'vervalt binnen 1 dag';
        aandacht.push(vervalMelding);
      } else if (dagen <= 7) {
        vervalMelding = `vervalt over ${dagen} dagen`;
        aandacht.push(vervalMelding);
      } else if (dagen <= 14) {
        vervalMelding = `vervalt over ${dagen} dagen`;
        aandacht.push(vervalMelding);
      }
    } else if (gekoppeld) {
      vervalMelding = 'vervaldatum onbekend';
      aandacht.push('toestemmingsverval nog niet vastgelegd');
    }
    if (!gekoppeld) zonderBron += 1;

    regels.push([
      a.name,
      bron,
      laatste ? laatste.toISOString().slice(0, 10) : '',
      a.bank_sync_status === 'ok' && laatste ? laatste.toISOString().slice(0, 10) : '',
      dekkingTot,
      status,
      fout,
      verval?.validUntil ?? '',
      vervalMelding,
      aandacht.join('; '),
    ].join(';'));

    console.log(
      `  ${String(a.name).slice(0, 30).padEnd(30)} ${status.padEnd(14)}`
      + `${(dekkingTot || '-').padEnd(12)} ${aandacht.join('; ')}`,
    );
  }

  fs.writeFileSync(uitvoer, regels.join('\n') + '\n', 'utf8');

  console.log();
  console.log(`rekeningen: ${accounts.length} | zonder koppeling: ${zonderBron}`
    + ` | met syncfout: ${metFout}`);
  console.log('statusbestand: _audit/bronstatus.csv');

  console.log();
  console.log('toestemmingsverval: vastgelegd per sessie in config/enablebanking-sessies.csv.');
  console.log('  Ontbrekende datum blijft onbekend; na herkoppelen: bash mac/finos.sh bankkoppeling na --schrijf.');

  if (metFout > 0) {
    process.exitCode = 1;
  }
} finally {
  try {
    await api.shutdown();
  } catch (error) {
    console.warn(`afsluiten mislukte: ${error.message}`);
  }
}
