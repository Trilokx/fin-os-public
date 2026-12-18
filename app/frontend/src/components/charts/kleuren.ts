import { useMemo } from 'react';
import { useThema } from '../../lib/weergave';

/** De kleuren uit de ontwerptokens zoals ze nu gelden (licht of donker), voor grafieken die geen CSS-variabelen kennen. */
export interface Kleuren {
  font: string;
  ink: string;
  ink2: string;
  ink3: string;
  surface: string;
  line: string;
  grid: string;
  axis: string;
  hover: string;
  in: string;
  inInk: string;
  out: string;
  series: string;
  n2: string;
  n3: string;
  /** De categorische reeks in vaste volgorde (--k1 … --k7), voor delen van een verdeling. */
  reeks: string[];
}

const lees = (naam: string): string => getComputedStyle(document.documentElement).getPropertyValue(`--${naam}`).trim();

export function leesKleuren(): Kleuren {
  return {
    font: lees('font'),
    ink: lees('ink'),
    ink2: lees('ink-2'),
    ink3: lees('ink-3'),
    surface: lees('surface'),
    line: lees('line'),
    grid: lees('grid'),
    axis: lees('axis'),
    hover: lees('hover'),
    in: lees('in'),
    inInk: lees('in-ink'),
    out: lees('out'),
    series: lees('series'),
    n2: lees('n2'),
    n3: lees('n3'),
    reeks: [1, 2, 3, 4, 5, 6, 7].map((i) => lees(`k${i}`)),
  };
}

/** Kleuren die meewisselen met het thema. */
export function useKleuren(): Kleuren {
  const { thema } = useThema();
  // biome-ignore lint/correctness/useExhaustiveDependencies: het thema bepaalt welke waarden de variabelen nu hebben
  return useMemo(leesKleuren, [thema]);
}

/** `#rrggbb` met doorzichtigheid; iets anders dan hex blijft ongewijzigd. */
export function metAlpha(kleur: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(kleur);
  if (!m) return kleur;
  const [, r, g, b] = m;
  return `rgba(${Number.parseInt(r ?? '0', 16)},${Number.parseInt(g ?? '0', 16)},${Number.parseInt(b ?? '0', 16)},${alpha})`;
}

/** Of de gebruiker minder beweging wil. */
export const weinigBeweging = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
