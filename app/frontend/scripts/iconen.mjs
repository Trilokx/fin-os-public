/**
 * Maakt de pictogrammen voor het beginscherm van een telefoon (PNG) uit het
 * beeldmerk. Het favicon zelf is de SVG in public/favicon.svg.
 *
 * Vierkant en zonder afronding: het besturingssysteem rondt zelf af. De F
 * staat in het midden, ruim binnen de veilige zone die iOS en Android laten staan.
 *
 * Gebruik (eenmalig, of als het beeldmerk verandert):  node scripts/iconen.mjs
 * Gebruikt de geïnstalleerde Chrome; zet CI=1 om de door Playwright geïnstalleerde Chromium te nemen.
 */
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#17130e"/>
  <rect x="9" y="8" width="4" height="16" rx="2" fill="#fff"/>
  <rect x="9" y="8" width="14" height="4" rx="2" fill="#fff"/>
  <rect x="9" y="14" width="10" height="4" rx="2" fill="#fff"/>
  <circle cx="22" cy="22" r="2.6" fill="#eb6834"/>
</svg>`;

const uit = (naam) => fileURLToPath(new URL(`../public/${naam}`, import.meta.url));
const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
try {
  for (const [naam, maat] of [
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
  ]) {
    const pagina = await browser.newPage({ viewport: { width: maat, height: maat }, deviceScaleFactor: 1 });
    await pagina.setContent(
      `<style>html,body{margin:0}svg{display:block;width:${maat}px;height:${maat}px}</style>${svg}`,
    );
    await pagina.screenshot({ path: uit(naam) });
    await pagina.close();
    console.log(`public/${naam} (${maat}x${maat})`);
  }
} finally {
  await browser.close();
}
