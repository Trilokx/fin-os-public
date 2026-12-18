/**
 * Maakt een deterministisch overzicht van terugkerende PayPal-uitgaven en
 * zoekt per transactie een ING-settlement binnen zeven dagen. Een
 * ING-transactie mag maximaal één keer worden gekoppeld.
 *
 * Bron: _audit/actual-tx.json, dus draai eerst:
 *   node actual/export.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(scriptDir, '..');
const candidates = [
  process.env.ACTUAL_EXPORT?.trim(),
  path.join(repoDir, '_audit', 'actual-tx.json'),
  path.resolve(repoDir, '..', '_audit', 'actual-tx.json'),
].filter(Boolean);
const inputFile = candidates.find(file => fs.existsSync(file));

if (!inputFile) {
  console.error('Geen Actual-export gevonden. Draai eerst: node actual/export.mjs');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

// Gebruik de betaalrekeningen uit config/rekeningen.csv; val anders terug op
// de voorbeeldnamen voor een omgeving zonder eigen configuratie.
function betaalrekeningNamen() {
  const pad = path.join(repoDir, 'config', 'rekeningen.csv');
  if (!fs.existsSync(pad)) return ['Hoofdrekening', '2e Betaalrekening'];
  const regels = fs.readFileSync(pad, 'utf8').replace(/^\uFEFF/, '')
    .split(/\r?\n/).filter((regel) => regel.trim());
  if (!regels.length) return ['Hoofdrekening', '2e Betaalrekening'];
  const koppen = regels[0].split(';').map((k) => k.trim());
  const namen = regels.slice(1).map((regel) => {
    const velden = regel.split(';');
    const rij = Object.fromEntries(koppen.map((k, i) => [k, (velden[i] ?? '').trim()]));
    return (rij.soort ?? '').toLowerCase() === 'betaal' ? rij.naam : null;
  }).filter(Boolean);
  return namen.length ? namen : ['Hoofdrekening', '2e Betaalrekening'];
}

const BETAALREKENINGEN = betaalrekeningNamen();
const paypal = data.transactions.filter(
  tx => tx.accountName === 'PayPal'
    && tx.amount < 0
    && !tx.starting_balance_flag,
);
const ing = data.transactions.filter(
  tx => BETAALREKENINGEN.includes(tx.accountName)
    && tx.amount < 0
    && /paypal/i.test(tx.imported_payee ?? ''),
);

const byMerchant = new Map();
for (const tx of paypal) {
  const merchant = tx.imported_payee?.trim() || 'Onbekende merchant';
  if (!byMerchant.has(merchant)) byMerchant.set(merchant, []);
  byMerchant.get(merchant).push(tx);
}

function findCandidates(tx) {
  const txDate = new Date(`${tx.date}T00:00:00Z`);
  return ing
    .map(candidate => ({
      candidate,
      days: Math.abs(
        (new Date(`${candidate.date}T00:00:00Z`) - txDate) / 86_400_000,
      ),
    }))
    .filter(({ candidate, days }) => candidate.amount === tx.amount && days <= 7)
    .sort((a, b) => a.days - b.days)
    .map(({ candidate }) => candidate);
}

const usedIngIds = new Set();
const matches = new Map();
for (const tx of [...paypal].sort((a, b) => a.date.localeCompare(b.date))) {
  const candidates = findCandidates(tx);
  const beschikbaar = candidates.filter(
    candidate => !usedIngIds.has(candidate.id),
  );
  if (beschikbaar.length === 1) {
    // Bedrag plus datum binnen zeven dagen is een aanwijzing, geen bewijs:
    // PayPal bundelt afschriften en hergebruikt bedragen. Daarom blijft dit
    // een voorstel. Alleen een gedeeld referentienummer zou 'bevestigd'
    // mogen heten, en dat komt in deze afschriften niet voor.
    matches.set(tx.id, {
      status: 'voorstel',
      match: beschikbaar[0],
      reden: 'bedrag en datum binnen zeven dagen, geen gedeeld referentienummer',
    });
    usedIngIds.add(beschikbaar[0].id);
  } else if (beschikbaar.length > 1) {
    matches.set(tx.id, {
      status: 'voorstel',
      match: beschikbaar[0],
      reden: 'meerdere ING-kandidaten',
    });
  } else {
    matches.set(tx.id, {
      status: 'onopgelost',
      match: null,
      reden: candidates.length
        ? 'mogelijk gebundeld of al gekoppeld'
        : 'geen gelijke ING-afschrift binnen zeven dagen',
    });
  }
}

function cadence(dates) {
  if (dates.length < 2) return 'eenmalig';
  const intervals = dates
    .slice(1)
    .map((date, index) =>
      (new Date(`${date}T00:00:00Z`) - new Date(`${dates[index]}T00:00:00Z`))
      / 86_400_000,
    );
  const monthlyLike = intervals.filter(days => days >= 20 && days <= 40).length;
  if (monthlyLike >= Math.ceil(intervals.length / 2)) return 'maandelijkse kandidaat';
  return 'terugkerend, niet vast maandelijks';
}

const rows = [...byMerchant.entries()]
  .map(([merchant, transactions]) => {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    const dates = [...new Set(sorted.map(tx => tx.date))];
    const voorgesteld = sorted.filter(
      tx => matches.get(tx.id)?.status === 'voorstel',
    ).length;
    const amounts = [...new Set(sorted.map(tx => (tx.amount / 100).toFixed(2)))];
    return {
      merchant,
      status: cadence(dates),
      count: sorted.length,
      amounts,
      total: sorted.reduce((sum, tx) => sum + tx.amount, 0) / 100,
      voorgesteld,
      dates,
    };
  })
  .sort((a, b) => b.count - a.count || a.merchant.localeCompare(b.merchant));

const details = paypal
  .sort((a, b) => a.date.localeCompare(b.date))
  .map(tx => ({ tx, ...matches.get(tx.id) }));

const lines = [
  '# PayPal-abonnementen en ING-settlement',
  '',
  `Bron: \`${path.relative(repoDir, inputFile).replaceAll('\\', '/')}\``,
  `PayPal-uitgaven: ${paypal.length}; voorstel: ${
    details.filter(item => item.status === 'voorstel').length
  }, onopgelost: ${details.filter(item => item.status === 'onopgelost').length}.`,
  '',
  'PayPal is hier alleen de merchantbron; ING blijft de bron van waarheid',
  'voor de feitelijke afschrijving. Elke koppeling heet bewust `voorstel`:',
  'bedrag en datum binnen zeven dagen is een aanwijzing, geen bewijs, omdat',
  'PayPal afschriften bundelt en dezelfde bedragen hergebruikt. `bevestigd`',
  'zou een gedeeld referentienummer vereisen en dat komt hier niet voor.',
  '`onopgelost` wordt nooit stil gecorrigeerd.',
  '',
  '## Terugkerende merchants',
  '',
  '| Merchant | Mogelijk abonnement | Keer | Bedragen | Totaal | Voorstel |',
  '| --- | --- | ---: | --- | ---: | ---: |',
  ...rows.map(row =>
    `| ${row.merchant} | ${row.status} | ${row.count} | ${
      row.amounts.join(', ')
    } | ${row.total.toFixed(2)} | ${row.voorgesteld}/${row.count} |`,
  ),
  '',
  '## Transacties en ING-settlement',
  '',
  '| Datum | Merchant | Bedrag | Status | ING-datum | ING-payee | Toelichting |',
  '| --- | --- | ---: | --- | --- | --- | --- |',
  ...details.map(({ tx, match, status, reden }) =>
    `| ${tx.date} | ${tx.imported_payee ?? 'Onbekende merchant'} | ${
      (tx.amount / 100).toFixed(2)
    } | ${status} | ${match?.date ?? '-'} | ${match?.imported_payee ?? '-'} | ${
      reden ?? 'een-op-een match'
    } |`,
  ),
  '',
  'Niet-exact gematchte regels zijn niet automatisch fout: PayPal kan',
  'betalingen bundelen of via een andere financieringsroute verwerken.',
  '',
];

const outputFile = path.join(repoDir, 'output', 'paypal-abonnementen.md');
fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, lines.join('\n'), 'utf8');
console.log(`PayPal-uitgaven: ${paypal.length}`);
console.log(`Merchantgroepen: ${rows.length}`);
console.log(
  `Voorstel: ${details.filter(item => item.status === 'voorstel').length}; `
  + `onopgelost: ${details.filter(item => item.status === 'onopgelost').length}`,
);
console.log(`geschreven: ${outputFile}`);
