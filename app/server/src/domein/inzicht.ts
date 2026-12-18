/**
 * Inzicht: waar het geld de afgelopen twaalf volle maanden heen ging, per
 * groep en categorie, naast de twaalf maanden daarvoor. Rekent met precies
 * dezelfde tellingen als Rapporten (`bouwRapport`), zodat elk getal daar
 * terug te vinden is.
 *
 * De signalen zijn vaste, uitlegbare drempels, geen oordeel: een post is
 * "groot" vanaf 10% van je uitgaven, "gestegen" als hij minstens anderhalf
 * keer zo groot werd én ruim € 50 per maand meer kost, "nieuw" als hij er
 * vorig jaar niet was en nu ruim € 50 per maand kost, "gedaald" als hij een
 * derde of meer kromp. "Onbekend" zijn "Te beoordelen" en contant geld: daar
 * is niet te zien waar het heen ging.
 */
import type { Inzicht, InzichtPeriode, InzichtPost, InzichtSignaal } from '@finos/shared';
import type { Boek } from './boek';
import { eindeMaand, maandVan, plusMaanden } from './datum';
import { TE_BEOORDELEN } from './nakijken';
import { bouwRapport } from './rapport';
import { bepaalVermogen, vermogenDelen } from './rekeningen';
import { herkenTerugkerend, type Oordelen } from './terugkerend';

/** € 50 per maand. */
const DREMPEL_PER_MAAND = 5_000;
const GROOT = 0.1;

const isOnbekend = (naam: string) => naam === TE_BEOORDELEN || /^contant/i.test(naam);
const isAflossing = (groep: string) => /schuld|aflos/i.test(groep);
/** Inkomen dat je bezit oplevert, en inkomen uit werk; op categorienaam. */
const isUitBezit = (naam: string) => /rente|dividend/i.test(naam);
const isUitWerk = (naam: string) => /salaris|loon/i.test(naam);

function signalen(
  totaal: number,
  vorig: number | null,
  aandeel: number,
  vorigVolledig: boolean,
  onbekend: boolean,
  maanden: number,
): InzichtSignaal[] {
  const DREMPEL = DREMPEL_PER_MAAND * maanden;
  const s: InzichtSignaal[] = [];
  if (aandeel >= GROOT) s.push('groot');
  // Vorig jaar netto negatief (meer terug dan uitgegeven): dan valt er niets te vergelijken.
  if (vorigVolledig && vorig !== null && vorig >= 0) {
    if (vorig > 0 && totaal >= vorig * 1.5 && totaal - vorig >= DREMPEL) s.push('gestegen');
    if (vorig === 0 && totaal >= DREMPEL) s.push('nieuw');
    if (vorig >= DREMPEL && totaal <= vorig * (2 / 3)) s.push('gedaald');
  }
  if (onbekend) s.push('onbekend');
  return s;
}

const AANTAL: Record<InzichtPeriode, number> = { '3m': 3, '6m': 6, '12m': 12 };

export function bouwInzicht(boek: Boek, oordelen: Oordelen = new Map(), periode: InzichtPeriode = '12m'): Inzicht {
  const n = AANTAL[periode];
  const maand = maandVan(boek.vandaag);
  const van = `${plusMaanden(maand, -n)}-01`;
  const tot = eindeMaand(plusMaanden(maand, -1));
  // Dezelfde maanden een jaar eerder: dan tellen seizoenen (vakantie, december) even zwaar mee.
  const vorigVan = `${plusMaanden(maand, -n - 12)}-01`;
  const vorigTot = eindeMaand(plusMaanden(maand, -13));
  const vraag = (soort: 'uitgaven' | 'inkomsten', v: string, t: string) =>
    bouwRapport(boek, { soort, periode: 'eigen', van: v, tot: t, per: 'maand', groepeer: 'categorie' });

  const uit = vraag('uitgaven', van, tot);
  const ink = vraag('inkomsten', van, tot);
  const eerste = boek.eersteBoeking;
  // Begint de administratie ergens in de eerste maand, dan telt die maand als volledig.
  const vorigVolledig = eerste !== null && maandVan(eerste) <= maandVan(vorigVan);
  const heeftVorig = eerste !== null && eerste <= vorigTot;
  const uitVorig = heeftVorig ? vraag('uitgaven', vorigVan, vorigTot) : null;
  const inkVorig = heeftVorig ? vraag('inkomsten', vorigVan, vorigTot) : null;

  // Zonder gegevens in de periode is er niets uitgegeven of verdiend.
  const uitTotaal = uit.totaal ?? 0;
  const inkTotaal = ink.totaal ?? 0;
  const maanden = Math.max(1, uit.vakken.length);
  const perMaand = (centen: number) => Math.round(centen / maanden);
  const vorigMaanden = Math.max(1, uitVorig?.vakken.length ?? 0);
  const vorigPer = new Map((uitVorig?.rijen ?? []).map((r) => [r.id, r.bedrag]));

  const post = (id: string, naam: string, totaal: number, aantal: number, vorig: number | null, onbekend: boolean) => {
    const aandeelUitgaven = uitTotaal > 0 ? totaal / uitTotaal : 0;
    return {
      id,
      naam,
      totaal,
      perMaand: perMaand(totaal),
      aandeelUitgaven,
      aandeelInkomen: inkTotaal > 0 ? totaal / inkTotaal : null,
      vorig,
      vorigPerMaand: vorig === null ? null : Math.round(vorig / vorigMaanden),
      aantal,
      signalen: signalen(totaal, vorig, aandeelUitgaven, vorigVolledig, onbekend, maanden),
    } satisfies InzichtPost;
  };

  const perGroep = new Map<string, { naam: string; categorieen: InzichtPost[]; vorig: number }>();
  let onbekend = 0;
  let aflossingen = 0;
  for (const r of uit.rijen) {
    const c = boek.categorie(r.id);
    const groep = c ? boek.groepVan(c) : 'Overig';
    const groepId = c?.group_id ?? 'overig';
    const vorig = heeftVorig ? (vorigPer.get(r.id) ?? 0) : null;
    const p = post(r.id, r.naam, r.bedrag, r.aantal, vorig, isOnbekend(r.naam));
    if (isOnbekend(r.naam)) onbekend += r.bedrag;
    if (isAflossing(groep)) aflossingen += r.bedrag;
    const g = perGroep.get(groepId) ?? { naam: groep, categorieen: [], vorig: 0 };
    g.categorieen.push(p);
    g.vorig += vorig ?? 0;
    perGroep.set(groepId, g);
  }
  // Een groep die vorig jaar wel geld kostte maar nu niet, telt ook mee in het vorige totaal van die groep.
  for (const r of uitVorig?.rijen ?? []) {
    const c = boek.categorie(r.id);
    if (!c || uit.rijen.some((x) => x.id === r.id)) continue;
    const g = perGroep.get(c.group_id);
    if (g) g.vorig += r.bedrag;
  }

  const groepen = [...perGroep.entries()]
    .map(([id, g]) => {
      const totaal = g.categorieen.reduce((s, c) => s + c.totaal, 0);
      const aantal = g.categorieen.reduce((s, c) => s + c.aantal, 0);
      return {
        ...post(id, g.naam, totaal, aantal, heeftVorig ? g.vorig : null, false),
        categorieen: g.categorieen.sort((a, b) => b.totaal - a.totaal),
      };
    })
    .sort((a, b) => b.totaal - a.totaal);

  let eenmaligTotaal = 0;
  let eenmaligAantal = 0;
  for (const t of boek.tx) {
    if (t.date < uit.van || t.date > tot || !boek.eenmalig(t) || boek.soort(t) !== 'uit') continue;
    eenmaligTotaal -= t.amount;
    eenmaligAantal += 1;
  }

  const over = inkTotaal - uitTotaal;
  const vorigUit = uitVorig?.totaal ?? 0;
  const vorigOnbekend = (uitVorig?.rijen ?? []).filter((r) => isOnbekend(r.naam)).reduce((s, r) => s + r.bedrag, 0);
  const vermogen = bepaalVermogen(boek);
  const inkomenUit = (past: (naam: string) => boolean) =>
    perMaand(ink.rijen.filter((r) => past(r.naam)).reduce((s, r) => s + r.bedrag, 0));
  const uitBezit = inkomenUit(isUitBezit);
  const vasteLasten = herkenTerugkerend(boek, oordelen).totalen.uitPerMaand;
  return {
    periode,
    maanden,
    van: uit.van,
    tot,
    vorigVan,
    vorigTot,
    vorigVolledig,
    inkomen: { totaal: inkTotaal, perMaand: perMaand(inkTotaal), vorig: inkVorig?.totaal ?? null },
    uitgaven: { totaal: uitTotaal, perMaand: perMaand(uitTotaal), vorig: uitVorig?.totaal ?? null },
    over: { totaal: over, perMaand: perMaand(over), spaarquote: inkTotaal > 0 ? over / inkTotaal : null },
    aflossingen: { totaal: aflossingen, perMaand: perMaand(aflossingen) },
    onbekend: {
      totaal: onbekend,
      perMaand: perMaand(onbekend),
      aandeel: uitTotaal > 0 ? onbekend / uitTotaal : 0,
    },
    eenmalig: { totaal: eenmaligTotaal, aantal: eenmaligAantal },
    vorigOnbekend: uitVorig
      ? {
          perMaand: Math.round(vorigOnbekend / vorigMaanden),
          aandeel: vorigUit > 0 ? vorigOnbekend / vorigUit : 0,
        }
      : null,
    groepen,
    balans: {
      bezit: vermogen.bezit,
      schuld: vermogen.schuld,
      netto: vermogen.netto,
      ...vermogenDelen(vermogen),
      inkomenUitBezitPerMaand: uitBezit,
      inkomenUitWerkPerMaand: inkomenUit(isUitWerk),
      vasteLastenPerMaand: vasteLasten,
      dekking: vasteLasten > 0 ? uitBezit / vasteLasten : null,
    },
  };
}
