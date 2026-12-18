import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { wisAlleMeldingen } from '../components/ui/Toast';
import { palette } from '../lib/palette';

// Tijden en datums worden altijd in Amsterdamse tijd getoond, ook op een CI-machine in UTC.
process.env.TZ = 'Europe/Amsterdam';

afterEach(() => {
  cleanup();
  // Meldingen leven buiten React; zonder dit ziet een volgende test nog de melding van de vorige.
  wisAlleMeldingen();
  palette.sluit();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-privacy');
  try {
    localStorage.clear();
  } catch {
    /* geen opslag in deze omgeving */
  }
});

// jsdom kent scrollIntoView niet; de zoekbalk (cmdk) gebruikt het om de gekozen regel in beeld te houden.
Element.prototype.scrollIntoView ??= () => {};

// De router scrolt naar boven bij een paginawissel; jsdom meldt dat elke keer als "Not implemented".
window.scrollTo = (() => {}) as typeof window.scrollTo;

// jsdom kent deze twee browserfuncties niet; onze componenten gebruiken ze wel.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;
