import { expect, type Page } from '@playwright/test';

/** Verzamelt alles wat er in de browser misgaat: consolefouten, uitzonderingen en mislukte verzoeken. */
export function volgFouten(page: Page): string[] {
  const fouten: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') fouten.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => fouten.push(`uitzondering: ${e.message}`));
  page.on('requestfailed', (r) => fouten.push(`mislukt: ${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => {
    if (r.status() >= 400) fouten.push(`http ${r.status()}: ${r.url()}`);
  });
  return fouten;
}

/** Wacht tot het dashboard er echt staat: de cijfers én de grafieken (die laden apart). */
export async function wachtOpDashboard(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'Op je rekeningen' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kasstroom' }).locator('svg path').first()).toBeAttached();
  await expect(page.getByRole('region', { name: 'Op je rekeningen' }).locator('svg path').first()).toBeAttached();
  // Animaties (700 ms) laten uitlopen, zodat schermafbeeldingen en contrastcontroles een rustig beeld zien.
  await page.waitForTimeout(900);
}
