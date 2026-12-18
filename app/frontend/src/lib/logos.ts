/**
 * De logo's die de app zelf meelevert: per merk één PNG van 128 px in
 * `public/logos`, eenmalig opgehaald van de eigen site van het merk (het
 * app-icoon). Bij het bekijken wordt niets van buiten opgehaald. Welke
 * transactie welk logo krijgt, bepaalt de server.
 */
import type { Logo } from '@finos/shared';

export const logoAdres = (logo: Logo): string => `${import.meta.env.BASE_URL}logos/${logo}.png`;
