import { type Kalender, KalenderSchema } from '@finos/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderApp } from '../../test/hulp';

function maakKalender(wijzig: (k: Kalender) => void = () => {}): Kalender {
  const dagen = Array.from({ length: 30 }, (_, i) => {
    const datum = `2026-09-${String(i + 1).padStart(2, '0')}`;
    const geschat = i + 1 > 15;
    return {
      datum,
      in: 0,
      uit: 0,
      aantal: 0,
      saldo: 100_000 - i * 1_000,
      geschat,
      verwacht: [] as Kalender['dagen'][number]['verwacht'],
    };
  });
  const k: Kalender = {
    maand: '2026-09',
    vandaag: '2026-09-15',
    vorige: '2026-08',
    volgende: '2026-10',
    dagen,
    totaal: { in: 280_000, uit: 52_000 },
    laagste: { saldo: 71_000, datum: '2026-09-30', geschat: true },
  };
  const derde = k.dagen[2];
  if (derde) Object.assign(derde, { uit: 2_000, aantal: 2 });
  const twintigste = k.dagen[19];
  if (twintigste) twintigste.verwacht = [{ naam: 'Netflix', bedrag: -1_499 }];
  wijzig(k);
  return KalenderSchema.parse(k);
}

describe('Kalender', () => {
  it('toont de dagen met uitgaven, het saldo en wat er verwacht wordt', async () => {
    mockFetch({ '/api/kalender': { json: maakKalender() } });
    await renderApp('/kalender');
    const kaart = (await screen.findByRole('region', { name: 'September 2026' })) as HTMLElement;
    expect(within(kaart).getByText(/laagste stand verwacht € 710 op 30 sep/)).toBeInTheDocument();
    const derde = within(kaart).getByRole('link', { name: /3 september: .*20,00 uitgegeven.*Toon de transacties/i });
    expect(decodeURIComponent(derde.getAttribute('href') ?? '')).toContain('van=2026-09-03');
    expect(within(kaart).getAllByText(/≈ Netflix/).length).toBeGreaterThan(0);
  });

  it('waarschuwt als het saldo naar verwachting onder nul komt, en bladert naar een andere maand', async () => {
    const { aanroepen } = mockFetch({
      '/api/kalender': {
        json: maakKalender((k) => (k.laagste = { saldo: -5_000, datum: '2026-09-28', geschat: true })),
      },
      '/api/kalender?maand=2026-08': { json: maakKalender((k) => (k.maand = '2026-08')) },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/kalender');
    expect(await screen.findByRole('alert')).toHaveTextContent(/naar verwachting onder nul op 28 sep/);
    await gebruiker.click(screen.getByRole('button', { name: 'Vorige maand' }));
    expect(await screen.findByRole('region', { name: 'Augustus 2026' })).toBeInTheDocument();
    expect(aanroepen.some((a) => a.pad === '/api/kalender?maand=2026-08')).toBe(true);
  });
});
