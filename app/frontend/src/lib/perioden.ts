/**
 * Keuzes voor een periode in het filter ("Deze maand", "Vorige maand"...),
 * uitgaande van de kalenderdag die de server als vandaag noemt. Alleen
 * datumtekst; er wordt niets met bedragen gerekend.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const delen = (iso: string): [number, number, number] => {
  const [j, m, d] = iso.split('-').map(Number);
  return [j ?? 0, m ?? 1, d ?? 1];
};

const eersteVan = (j: number, m: number) => `${j}-${pad(m)}-01`;
const laatsteVan = (j: number, m: number) => `${j}-${pad(m)}-${pad(new Date(Date.UTC(j, m, 0)).getUTCDate())}`;

export interface PeriodeKeuze {
  sleutel: string;
  label: string;
  van: string | undefined;
  tot: string | undefined;
}

export function periodeKeuzes(vandaag: string): PeriodeKeuze[] {
  const [j, m] = delen(vandaag);
  const vorigeJaar = m === 1 ? j - 1 : j;
  const vorigeMaand = m === 1 ? 12 : m - 1;
  const drieTerug = new Date(Date.UTC(j, m - 3, 1));
  return [
    { sleutel: 'deze-maand', label: 'Deze maand', van: eersteVan(j, m), tot: vandaag },
    {
      sleutel: 'vorige-maand',
      label: 'Vorige maand',
      van: eersteVan(vorigeJaar, vorigeMaand),
      tot: laatsteVan(vorigeJaar, vorigeMaand),
    },
    {
      sleutel: 'drie-maanden',
      label: 'Laatste 3 maanden',
      van: eersteVan(drieTerug.getUTCFullYear(), drieTerug.getUTCMonth() + 1),
      tot: vandaag,
    },
    { sleutel: 'dit-jaar', label: 'Dit jaar', van: `${j}-01-01`, tot: vandaag },
    { sleutel: 'alles', label: 'Alles', van: undefined, tot: undefined },
  ];
}

/** Welke keuze hoort bij deze begin- en einddatum, of `undefined` voor een eigen periode. */
export function herkenPeriode(
  vandaag: string,
  van: string | undefined,
  tot: string | undefined,
): PeriodeKeuze | undefined {
  return periodeKeuzes(vandaag).find((k) => k.van === van && k.tot === tot);
}
