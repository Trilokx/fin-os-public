/**
 * Maakt van nieuwe geldstromen tussen eigen rekeningen echte overboekingen.
 *
 * Twee gevallen, na elke bank-sync:
 * 1. Creditcardaflossing op een betaalrekening ("Betaling naar creditcard").
 *    Staat de kaartregel er al (kaart-CSV eerder ingelezen), dan worden de
 *    twee gekoppeld. Anders maakt Actual de kaartkant aan; importeer_creditcard
 *    slaat die aflossing daarna over in plaats van hem dubbel te boeken.
 * 2. Overboeking tussen Hoofdrekening en Betaalrekening, herkend aan het IBAN
 *    van de andere eigen rekening in de omschrijving. Alleen koppelen als er
 *    precies een passende tegenboeking is (zelfde bedrag, max. 3 dagen
 *    verschil); anders wachten tot de andere bank-sync hem heeft.
 *
 * Zonder koppeling telt zo'n regel als uitgave of inkomen: de kaartuitgaven
 * zouden dubbel meetellen.
 *
 * Schrijven gebeurt in een batch via client.send('transactions-batch-update')
 * met runTransfers: false, en beide kanten volledig ingevuld (payee van de
 * andere rekening, transfer_id naar elkaar, geen categorie). Niet via
 * api.updateTransaction: die wacht niet op Actual's eigen overboekingslogica,
 * waardoor die halverwege kan stoppen (gezien op 30-09-2026: payee gezet,
 * tegenboeking nooit aangemaakt). Na afloop: saldi van alle rekeningen gelijk,
 * met uitzondering van de kaart bij nieuw aangemaakte tegenboekingen.
 *
 * Gebruik: zie actual/verbinding.mjs (rapport, --kopie, FINOS_SCHRIJVEN=1).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';

import { dagenTussen, laadAlles, open } from './verbinding.mjs';

const KAART = 'Creditcard';
// Eigen betaalrekeningen en hun IBAN, uit config/eigen-rekeningen.csv (naam;iban; buiten Git).
const EIGEN = Object.fromEntries(
  fs
    .readFileSync(new URL('../config/eigen-rekeningen.csv', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .map((regel) => regel.split(';').map((veld) => veld.trim()))
    .filter(([naam, iban]) => naam && iban),
);
const KAART_TEKST = /betaling naar creditcard|incasso ing creditcard|creditcard more/i;
const SINDS = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);

const { api, client, schrijven } = await open();
let exitcode = 0;
try {
  const voor = await laadAlles(SINDS);
  const naam = new Map(voor.accounts.map(a => [a.id, a.name]));
  const idVan = new Map(voor.accounts.map(a => [a.name, a.id]));
  const payees = await api.getPayees();
  const payeeVan = new Map(payees.filter(p => p.transfer_acct).map(p => [p.transfer_acct, p]));
  const transferPayee = new Set(payees.filter(p => p.transfer_acct).map(p => p.id));
  const tekst = t => `${t.imported_payee ?? ''} ${t.notes ?? ''} ${payees.find(p => p.id === t.payee)?.name ?? ''}`;
  const los = t => !t.transfer_id && !transferPayee.has(t.payee) && !t.is_parent && !t.is_child && !t.starting_balance_flag;

  const kaartId = idVan.get(KAART);
  const alle = [...voor.regels.values()];
  const gebruikt = new Set();
  const acties = [];

  // 1. Creditcardaflossingen
  for (const a of alle) {
    const rek = naam.get(a.account);
    if (!(rek in EIGEN) || a.amount >= 0 || !los(a) || !KAART_TEKST.test(tekst(a)) || !kaartId) continue;
    const kaartkant = alle.filter(b => b.account === kaartId && los(b) && b.amount === -a.amount
      && dagenTussen(a.date, b.date) <= 7 && !gebruikt.has(b.id));
    if (kaartkant.length === 1) {
      gebruikt.add(kaartkant[0].id);
      acties.push({ soort: 'koppel', a, b: kaartkant[0], label: `aflossing ${a.date} ${(a.amount / 100).toFixed(2)} (kaartregel bestond al)` });
    } else if (kaartkant.length === 0) {
      acties.push({ soort: 'maak', a, naar: kaartId, label: `aflossing ${a.date} ${(a.amount / 100).toFixed(2)} (kaartkant aanmaken)` });
    } else {
      console.log(`overgeslagen, meerdere kaartregels passen: ${a.date} ${(a.amount / 100).toFixed(2)}`);
    }
  }

  // 2. Hoofdrekening <-> Betaalrekening
  for (const rekA of Object.keys(EIGEN)) {
    const rekB = Object.keys(EIGEN).find(r => r !== rekA);
    const ibanB = EIGEN[rekB];  // de uitgaande kant noemt het IBAN van de ontvanger
    for (const a of alle) {
      if (naam.get(a.account) !== rekA || a.amount >= 0 || !los(a) || gebruikt.has(a.id)) continue;
      if (!tekst(a).includes(ibanB)) continue;
      const kandidaten = alle.filter(b => naam.get(b.account) === rekB && los(b) && b.amount === -a.amount
        && dagenTussen(a.date, b.date) <= 3 && !gebruikt.has(b.id));
      if (kandidaten.length !== 1) {
        console.log(`wacht: ${a.date} ${rekA} ${(a.amount / 100).toFixed(2)} (${kandidaten.length} tegenboekingen)`);
        continue;
      }
      gebruikt.add(a.id);
      gebruikt.add(kandidaten[0].id);
      acties.push({ soort: 'koppel', a, b: kandidaten[0], label: `${rekA} -> ${rekB} ${a.date} ${(-a.amount / 100).toFixed(2)}` });
    }
  }

  console.log(`te koppelen: ${acties.length}`);
  for (const x of acties) console.log(`  ${x.label}`);

  if (schrijven && acties.length) {
    const added = [];
    const updated = [];
    for (const x of acties) {
      if (x.soort === 'maak') {
        const id = randomUUID();
        added.push({
          id, account: x.naar, date: x.a.date, amount: -x.a.amount,
          payee: payeeVan.get(x.a.account).id, transfer_id: x.a.id,
          notes: x.a.notes ?? null, category: null, cleared: false,
        });
        updated.push({ id: x.a.id, payee: payeeVan.get(x.naar).id, transfer_id: id, category: null });
      } else {
        updated.push({ id: x.b.id, payee: payeeVan.get(x.a.account).id, transfer_id: x.a.id, category: null });
        updated.push({ id: x.a.id, payee: payeeVan.get(x.b.account).id, transfer_id: x.b.id, category: null });
      }
    }
    await client.send('transactions-batch-update', { added, updated, runTransfers: false });

    const na = await laadAlles(SINDS);
    const fouten = [];
    const gemaakt = acties.filter(x => x.soort === 'maak');
    const verwachtKaart = gemaakt.reduce((s, x) => s - x.a.amount, 0);
    if (na.regels.size !== voor.regels.size + gemaakt.length) {
      fouten.push(`aantal regels ${voor.regels.size} -> ${na.regels.size}, verwacht +${gemaakt.length}`);
    }
    for (const r of voor.accounts) {
      const verschil = (na.saldi.get(r.id) ?? 0) - (voor.saldi.get(r.id) ?? 0);
      const verwacht = r.id === kaartId ? verwachtKaart : 0;
      if (verschil !== verwacht) fouten.push(`saldo ${r.name} veranderde ${verschil / 100}, verwacht ${verwacht / 100}`);
    }
    for (const x of acties) {
      const a = na.regels.get(x.a.id);
      const b = a?.transfer_id ? na.regels.get(a.transfer_id) : null;
      if (!a || !b || b.transfer_id !== a.id) fouten.push(`niet wederkerig: ${x.label}`);
      else if (a.category || b.category) fouten.push(`categorie blijft: ${x.label}`);
    }
    if (fouten.length) {
      exitcode = 2;
      console.log('CONTROLE MISLUKT:');
      for (const f of fouten) console.log(`  ${f}`);
    } else {
      console.log('Controle geslaagd: alle koppelingen wederkerig, saldi zoals verwacht.');
    }
  } else if (!schrijven) {
    console.log('Alleen rapport. Schrijven: --kopie ... of FINOS_SCHRIJVEN=1 (live).');
  }
} finally {
  await api.shutdown();
}
process.exit(exitcode);
