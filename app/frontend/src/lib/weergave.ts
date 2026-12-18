/**
 * Weergavevoorkeuren: licht of donker, en bedragen verbergen. De waarheid
 * staat op het <html>-element (data-theme, data-privacy), zodat CSS er direct
 * op kan reageren; React leest het via een externe opslag.
 */
import { useSyncExternalStore } from 'react';
import { opslag } from './opslag';

export type Thema = 'light' | 'dark';

const luisteraars = new Set<() => void>();
const abonneer = (luisteraar: () => void) => {
  luisteraars.add(luisteraar);
  return () => luisteraars.delete(luisteraar);
};
const meld = () => {
  for (const l of luisteraars) l();
};

const root = () => document.documentElement;
const themaNu = (): Thema => (root().dataset.theme === 'dark' ? 'dark' : 'light');
const privacyNu = (): boolean => root().dataset.privacy === 'aan';

export function zetThema(thema: Thema): void {
  root().dataset.theme = thema;
  opslag.schrijf('finos-thema', thema);
  meld();
}

export function zetPrivacy(aan: boolean): void {
  if (aan) root().dataset.privacy = 'aan';
  else delete root().dataset.privacy;
  opslag.schrijf('finos-privacy', aan ? '1' : '0');
  meld();
}

/** Eén keer bij het starten: het thema volgt het systeem zolang de gebruiker niets koos. */
export function startWeergave(): void {
  const donker = matchMedia('(prefers-color-scheme: dark)');
  donker.addEventListener('change', (e) => {
    const gekozen = opslag.lees('finos-thema');
    if (gekozen === 'light' || gekozen === 'dark') return;
    root().dataset.theme = e.matches ? 'dark' : 'light';
    meld();
  });
}

export function useThema(): { thema: Thema; wissel: () => void } {
  const thema = useSyncExternalStore(abonneer, themaNu, () => 'light' as const);
  return { thema, wissel: () => zetThema(thema === 'dark' ? 'light' : 'dark') };
}

/** Of een mediaquery nu geldt, bijvoorbeeld `(max-width: 820px)` voor een telefoon. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (verander) => {
      const m = matchMedia(query);
      m.addEventListener('change', verander);
      return () => m.removeEventListener('change', verander);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

export function usePrivacy(): { verborgen: boolean; wissel: () => void } {
  const verborgen = useSyncExternalStore(abonneer, privacyNu, () => false);
  return { verborgen, wissel: () => zetPrivacy(!verborgen) };
}
