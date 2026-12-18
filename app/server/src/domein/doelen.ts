/**
 * Doelen: sparen naar een bedrag in een spaarpot, of een schuld aflossen tot
 * nul. Voortgang komt uit het saldo van de rekening; de inleg per maand uit
 * wat er netto bij kwam (overboekingen erin min eruit, rente inbegrepen, een
 * beginsaldo niet). Rente op een schuld verzinnen we niet: wat nodig is per
 * maand is het resterende bedrag gedeeld door de maanden tot de deadline.
 */
import fs from 'node:fs';
import type { Doel, Doelen, DoelInvoer, IsoDatum, Maand } from '@finos/shared';
import type { Boek } from './boek';
import { maandVan, plusMaanden } from './datum';
import { rond } from './hulp';
import { bepaalVermogen } from './rekeningen';

/** Een id uit een naam: "Jaarlijkse & Sociale Kosten" wordt "jaarlijkse-sociale-kosten". */
export const doelId = (naam: string): string =>
  naam
    .toLocaleLowerCase('nl')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'doel';

/** "1234,56" (of "1.234,56") naar centen; leeg of onleesbaar is `null`. */
export function centenUitTekst(tekst: string | undefined): number | null {
  const schoon = (tekst ?? '').trim().replace(/\./g, '').replace(',', '.');
  if (!schoon) return null;
  const getal = Number(schoon);
  return Number.isFinite(getal) ? Math.round(getal * 100) : null;
}

/**
 * De doelen uit `config/doelen.csv` (pot;doel;deadline;inleg_pm;prioriteit;bevestigd),
 * gekoppeld aan de spaarpot met dezelfde naam. Zo begint de app met wat er al was.
 */
export function leesDoelenCsv(pad: string, boek: Boek): DoelInvoer[] {
  if (!fs.existsSync(pad)) return [];
  const regels = fs
    .readFileSync(pad, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((r) => r.trim());
  const kop = (regels[0] ?? '').split(';');
  const kolom = (rij: string[], naam: string) => rij[kop.indexOf(naam)]?.trim() ?? '';
  return regels.slice(1).map((regel, i) => {
    const rij = regel.split(';');
    const naam = kolom(rij, 'pot') || `Doel ${i + 1}`;
    const rekening = boek.rekeningVanNaam(naam);
    const deadline = kolom(rij, 'deadline');
    return {
      id: doelId(naam),
      naam,
      rekeningId: rekening && !rekening.closed ? rekening.id : null,
      soort: 'sparen' as const,
      doelBedrag: centenUitTekst(kolom(rij, 'doel')),
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
      inlegPerMaand: centenUitTekst(kolom(rij, 'inleg_pm')),
      prioriteit: Math.min(99, Math.max(1, Number.parseInt(kolom(rij, 'prioriteit'), 10) || i + 1)),
      bevestigd: /^(ja|j|true|1)$/i.test(kolom(rij, 'bevestigd')),
    };
  });
}

/** Maanden van deze maand tot en met de maand van de deadline (deze maand telt mee), minstens 1. */
function maandenTot(nu: Maand, deadline: IsoDatum): number {
  const [j1, m1] = nu.split('-').map(Number) as [number, number];
  const [j2, m2] = deadline.slice(0, 7).split('-').map(Number) as [number, number];
  return Math.max(1, (j2 - j1) * 12 + (m2 - m1) + 1);
}

export function bouwDoelen(boek: Boek, invoer: readonly DoelInvoer[], bron: Doelen['bron']): Doelen {
  const nu = maandVan(boek.vandaag);
  const twaalf = Array.from({ length: 12 }, (_, i) => plusMaanden(nu, i - 11));
  const zes = twaalf.slice(5, 11); // de zes volle maanden vóór deze

  const doelen: Doel[] = invoer.map((d) => {
    const rekening = d.rekeningId ? boek.rekening(d.rekeningId) : undefined;
    const tx = rekening ? boek.transactiesVan(rekening.id) : [];
    const saldo = rekening ? boek.saldo(rekening.id) : null;
    const perMaand = new Map<Maand, number>();
    for (const t of tx) {
      if (t.starting_balance_flag) continue;
      perMaand.set(maandVan(t.date), (perMaand.get(maandVan(t.date)) ?? 0) + t.amount);
    }
    // Alleen volle maanden waarin de rekening al bestond tellen mee in het gemiddelde.
    const eerste = tx.reduce<IsoDatum | null>((m, t) => (m === null || t.date < m ? t.date : m), null);
    const meetellen = eerste ? zes.filter((m) => m > maandVan(eerste)) : [];
    const gemiddeldeInleg = meetellen.length
      ? rond(meetellen.reduce((s, m) => s + (perMaand.get(m) ?? 0), 0) / meetellen.length)
      : null;

    let resterend: number | null = null;
    let voortgang: number | null = null;
    if (saldo !== null && d.soort === 'sparen' && d.doelBedrag) {
      resterend = Math.max(0, d.doelBedrag - saldo);
      voortgang = Math.max(0, Math.min(100, Math.floor((saldo / d.doelBedrag) * 100)));
    } else if (saldo !== null && d.soort === 'aflossen') {
      resterend = Math.max(0, -saldo);
      // De hoogste schuld die we kennen is het beginpunt; eerder verzinnen we niets.
      let lopend = 0;
      let hoogste = 0;
      for (const t of [...tx].sort((a, b) => a.date.localeCompare(b.date))) {
        lopend += t.amount;
        hoogste = Math.max(hoogste, -lopend);
      }
      voortgang = hoogste > 0 ? Math.max(0, Math.min(100, Math.floor(((hoogste - resterend) / hoogste) * 100))) : null;
    }

    const nodigPerMaand =
      resterend && resterend > 0 && d.deadline ? Math.ceil(resterend / maandenTot(nu, d.deadline)) : null;
    const tempo = gemiddeldeInleg !== null && gemiddeldeInleg > 0 ? gemiddeldeInleg : (d.inlegPerMaand ?? null);
    const verwachtBereikt =
      resterend && resterend > 0 && tempo && tempo > 0 ? plusMaanden(nu, Math.ceil(resterend / tempo)) : null;
    let status: Doel['status'] = 'onbekend';
    if (resterend === 0) status = 'bereikt';
    else if (nodigPerMaand !== null && tempo !== null) status = tempo >= nodigPerMaand ? 'op-koers' : 'achter';

    return {
      ...d,
      id: d.id ?? doelId(d.naam),
      doelBedrag: d.doelBedrag ?? null,
      deadline: d.deadline ?? null,
      inlegPerMaand: d.inlegPerMaand ?? null,
      rekeningId: rekening ? rekening.id : null,
      rekening: rekening?.name ?? null,
      saldo,
      resterend,
      voortgang,
      nodigPerMaand,
      gemiddeldeInleg,
      inleg: rekening ? twaalf.map((maand) => ({ maand, bedrag: perMaand.get(maand) ?? 0 })) : [],
      verwachtBereikt,
      status,
    };
  });
  doelen.sort((a, b) => a.prioriteit - b.prioriteit || a.naam.localeCompare(b.naam, 'nl'));

  // Een creditcard los je elke maand af; daar hoort geen doel bij.
  const metDoel = new Set([...doelen.map((d) => d.rekeningId), boek.rekeningVanNaam(boek.indeling.kaart)?.id]);
  const beschikbaar = bepaalVermogen(boek)
    .rekeningen.filter((r) => (r.groep === 'sparen' || r.groep === 'schulden') && !metDoel.has(r.id))
    .map((r) => ({
      rekeningId: r.id,
      naam: r.naam,
      soort: r.groep === 'sparen' ? ('sparen' as const) : ('aflossen' as const),
    }));

  return { vandaag: boek.vandaag, doelen, beschikbaar, bron };
}
