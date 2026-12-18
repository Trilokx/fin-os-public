/**
 * Opmaak in het Nederlands: `−€ 1.234,56`, `+€ 22,00`, "29 sep".
 *
 * De opmaak rekent met hele centen en gehele getallen, nooit met kommagetallen,
 * zodat een bedrag op het scherm altijd precies het bedrag is dat de server
 * stuurde.
 */

const MIN = '−';
const NBSP = ' ';
const groep = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 });

const MAANDKORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'] as const;
const MAANDLANG = [
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
] as const;
const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'] as const;

export interface EuroOpties {
  /** Met centen (standaard) of afgerond op hele euro's. */
  dec?: boolean;
  /** Een plusteken voor positieve bedragen. */
  plus?: boolean;
  /** Met eurosymbool (standaard). */
  sym?: boolean;
}

/** Euro's en centen van een bedrag in centen, zonder teken; afgerond op hele euro's als `dec` uit staat. */
function delen(centen: number, dec: boolean): { euros: number; cent: number } {
  const abs = Math.abs(centen);
  return dec ? { euros: Math.floor(abs / 100), cent: abs % 100 } : { euros: Math.floor((abs + 50) / 100), cent: 0 };
}

/** `−€ 1.234,56`. Een bedrag dat op de getoonde nauwkeurigheid nul is, krijgt nooit een teken. */
export function euro(centen: number, { dec = true, plus = false, sym = true }: EuroOpties = {}): string {
  const { euros, cent } = delen(centen, dec);
  const getal = dec ? `${groep.format(euros)},${String(cent).padStart(2, '0')}` : groep.format(euros);
  const nul = euros === 0 && cent === 0;
  const teken = nul ? '' : centen < 0 ? MIN : plus ? '+' : '';
  return `${teken}${sym ? `€${NBSP}` : ''}${getal}`;
}

export interface GroteDelen {
  negatief: boolean;
  euros: string;
  cent: string;
}

/** Voor grote getallen: euro's groot, centen klein. */
export function groteDelen(centen: number): GroteDelen {
  const { euros, cent } = delen(centen, true);
  return {
    negatief: centen < 0 && !(euros === 0 && cent === 0),
    euros: groep.format(euros),
    cent: String(cent).padStart(2, '0'),
  };
}

/** Bedrag voor een as van een grafiek: hele euro's, met min-teken. */
export function asBedrag(centen: number): string {
  const { euros } = delen(centen, false);
  return `${centen < 0 && euros !== 0 ? MIN : ''}${groep.format(euros)}`;
}

/** Bedrag voor schermlezers, zonder de opmaak die het visueel splitst. */
export const bedragTekst = (centen: number, opties?: EuroOpties): string => euro(centen, opties).replace(NBSP, ' ');

const deel = (iso: string): [number, number, number] => {
  const [j, m, d] = iso.split('-').map(Number);
  return [j ?? 0, m ?? 1, d ?? 1];
};

/** "29 sep" */
export function korteDatum(iso: string): string {
  const [, m, d] = deel(iso);
  return `${d} ${MAANDKORT[m - 1] ?? ''}`;
}

/** "29 september 2026" */
export function langeDatum(iso: string): string {
  const [j, m, d] = deel(iso);
  return `${d} ${MAANDLANG[m - 1] ?? ''} ${j}`;
}

/** "woensdag 30 september" */
export function dagEnDatum(iso: string): string {
  const [j, m, d] = deel(iso);
  const dag = DAGEN[new Date(Date.UTC(j, m - 1, d)).getUTCDay()] ?? '';
  return `${dag} ${d} ${MAANDLANG[m - 1] ?? ''}`;
}

/**
 * Kop boven een dag in een lijst: "Vandaag", "Gisteren", anders "Woensdag 23
 * september", met het jaar erbij als het niet dit jaar is.
 */
export function dagKop(iso: string, vandaag: string): string {
  if (iso === vandaag) return 'Vandaag';
  const [j, m, d] = deel(vandaag);
  if (iso === new Date(Date.UTC(j, m - 1, d - 1)).toISOString().slice(0, 10)) return 'Gisteren';
  const jaar = iso.slice(0, 4);
  return `${hoofdletter(dagEnDatum(iso))}${jaar === vandaag.slice(0, 4) ? '' : ` ${jaar}`}`;
}

/** "september 2026" */
export function maandNaam(maand: string): string {
  const [j, m] = deel(`${maand}-01`);
  return `${MAANDLANG[m - 1] ?? ''} ${j}`;
}

/** "sep" */
export function maandKort(maand: string): string {
  const [, m] = deel(`${maand}-01`);
  return MAANDKORT[m - 1] ?? '';
}

/** "september 2026", "3e kwartaal 2026" of "2026", bij een sleutel van de kasstroom. */
export function periodeNaam(sleutel: string): string {
  const kwartaal = /^(\d{4})-K([1-4])$/.exec(sleutel);
  if (kwartaal) return `${kwartaal[2]}e kwartaal ${kwartaal[1]}`;
  return /^\d{4}-\d{2}$/.test(sleutel) ? maandNaam(sleutel) : sleutel;
}

/** Een vak van een rapport voluit: "30 september 2026", "week 39 van 2026", of zoals `periodeNaam`. */
export function vakNaam(sleutel: string): string {
  const week = /^(\d{4})-W(\d{2})$/.exec(sleutel);
  if (week) return `week ${Number(week[2])} van ${week[1]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(sleutel) ? langeDatum(sleutel) : periodeNaam(sleutel);
}

/** Een vak van een rapport kort, voor een as: "30 sep", "wk 39", of zoals `periodeKort`. */
export function vakKort(sleutel: string): string {
  const week = /^(\d{4})-W(\d{2})$/.exec(sleutel);
  if (week) return `wk ${Number(week[2])}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(sleutel) ? korteDatum(sleutel) : periodeKort(sleutel);
}

/** Kort voor een as: "sep", "K3 '26" of "2026". */
export function periodeKort(sleutel: string): string {
  const kwartaal = /^(\d{4})-K([1-4])$/.exec(sleutel);
  if (kwartaal) return `K${kwartaal[2]} '${kwartaal[1]?.slice(2)}`;
  return /^\d{4}-\d{2}$/.test(sleutel) ? maandKort(sleutel) : sleutel;
}

export const hoofdletter = (tekst: string): string => tekst.charAt(0).toUpperCase() + tekst.slice(1);

/** "16:53" in de tijdzone van de gebruiker. */
export function kloktijd(tijdstip: string): string {
  return new Date(tijdstip).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
}

/** Dag, datum en tijd: "vandaag 16:53", "gisteren 07:30", anders "29 sep 07:30". */
export function tijdstipTekst(tijdstip: string, vandaag: string): string {
  const d = new Date(tijdstip);
  const dagIso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(d);
  const [j, m, dag] = deel(vandaag);
  const gisteren = new Date(Date.UTC(j, m - 1, dag - 1)).toISOString().slice(0, 10);
  const wanneer = dagIso === vandaag ? 'vandaag' : dagIso === gisteren ? 'gisteren' : korteDatum(dagIso);
  return `${wanneer} ${kloktijd(tijdstip)}`;
}

export const meervoud = (n: number, een: string, meer: string): string => (n === 1 ? `1 ${een}` : `${n} ${meer}`);
