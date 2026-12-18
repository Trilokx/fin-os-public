/**
 * Maakt de schermafbeeldingen voor de README (`docs/assets/`), altijd van de
 * demo met verzonnen gegevens, nooit van de echte administratie.
 *
 * Start eerst de demo (twee terminals, vanuit app/):
 *   npm run dev --workspace @finos/server
 *   npm run dev --workspace @finos/frontend
 * en dan:
 *   npm run schermafbeeldingen --workspace @finos/frontend
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const hier = path.dirname(fileURLToPath(import.meta.url));
const doel = path.resolve(hier, '..', '..', '..', 'docs', 'assets');
const basis = process.env.FINOS_DEMO_URL ?? 'http://localhost:5173';

const schermen = [
  { naam: 'dashboard-licht', pad: '/', thema: 'light' },
  { naam: 'dashboard-donker', pad: '/', thema: 'dark' },
  { naam: 'transacties', pad: '/transacties', thema: 'light' },
  { naam: 'kalender', pad: '/kalender', thema: 'dark' },
  { naam: 'kasstroom', pad: '/kasstroom', thema: 'light' },
  { naam: 'budget', pad: '/budget', thema: 'light' },
  { naam: 'terugkerend', pad: '/terugkerend', thema: 'dark' },
  { naam: 'rekeningen', pad: '/rekeningen', thema: 'light' },
  { naam: 'telefoon-licht', pad: '/', thema: 'light', telefoon: true },
  { naam: 'telefoon-donker', pad: '/transacties', thema: 'dark', telefoon: true },
];

mkdirSync(doel, { recursive: true });
// Lokaal de geïnstalleerde Chrome, in CI de Chromium van Playwright (zoals de e2e-tests).
const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
try {
  for (const s of schermen) {
    const context = await browser.newContext({
      viewport: s.telefoon ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: s.thema,
      reducedMotion: 'reduce',
      locale: 'nl-NL',
    });
    const pagina = await context.newPage();
    await pagina.goto(`${basis}${s.pad}`, { waitUntil: 'networkidle' });
    await pagina.getByRole('heading', { level: 1 }).first().waitFor();
    // Grafieken en logo's laten uittekenen.
    await pagina.waitForTimeout(1200);
    const bestand = path.join(doel, `${s.naam}.png`);
    await pagina.screenshot({ path: bestand });
    console.log(bestand);
    await context.close();
  }

  // De banner: banner.html (met het eigen lettertype en het donkere dashboard van hierboven).
  const context = await browser.newContext({ viewport: { width: 1280, height: 440 }, deviceScaleFactor: 2 });
  const pagina = await context.newPage();
  await pagina.goto(pathToFileURL(path.join(hier, 'banner.html')).href, { waitUntil: 'networkidle' });
  await pagina.evaluate(() => document.fonts.ready);
  const banner = path.join(doel, 'banner.png');
  await pagina.screenshot({ path: banner });
  console.log(banner);
  await context.close();
} finally {
  await browser.close();
}
