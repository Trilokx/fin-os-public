import { type Gezondheid, GezondheidSchema } from '@finos/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { maakDashboard, mockFetch, renderApp } from '../../test/hulp';

vi.mock('../../components/charts/EChartCanvas', () => ({ default: () => <div data-testid="grafiek" /> }));

const gezondheid = (wijzig: (g: Gezondheid) => void = () => {}): Gezondheid => {
  const g: Gezondheid = {
    vandaag: '2026-09-30',
    controles: [
      { sleutel: 'sync', groep: 'gegevens', titel: 'Bank-sync', status: 'goed', tekst: 'Laatste geslaagde sync.' },
      {
        sleutel: 'controle',
        groep: 'gegevens',
        titel: 'Onafhankelijke controle',
        status: 'let-op',
        tekst: '2 afwijkingen.',
      },
      {
        sleutel: 'koppeling-ing',
        groep: 'bank',
        titel: 'ING (2 rekeningen)',
        status: 'goed',
        tekst: 'Toestemming tot 25 december 2026.',
      },
      { sleutel: 'backup-mac', groep: 'backup', titel: 'Back-up op de Mac', status: 'onbekend', tekst: 'Nog niets.' },
      { sleutel: 'wijzigingslog', groep: 'app', titel: 'Wijzigingslog', status: 'fout', tekst: 'Onleesbaar.' },
    ],
    samenvatting: { goed: 2, letOp: 1, fout: 1, onbekend: 1 },
  };
  wijzig(g);
  return GezondheidSchema.parse(g);
};

const basis = { '/api/dashboard': { json: maakDashboard() } };

describe('Instellingen', () => {
  it('toont elke controle per groep met haar status, en de samenvatting', async () => {
    mockFetch({ ...basis, '/api/gezondheid': { json: gezondheid() } });
    await renderApp('/instellingen');
    const kaart = await screen.findByRole('region', { name: 'Datagezondheid' });
    expect(within(kaart).getByText(/1 fout · 1 let op · 2 in orde · 1 onbekend/)).toBeInTheDocument();
    const gegevens = within(kaart).getByRole('region', { name: 'Gegevens' });
    expect(within(gegevens).getAllByRole('listitem')).toHaveLength(2);
    expect(within(gegevens).getByText('Let op')).toBeInTheDocument();
    expect(within(kaart).getByRole('region', { name: 'De app zelf' })).toHaveTextContent(/WijzigingslogFout/);
    const bank = screen.getByRole('region', { name: 'Bankkoppelingen' });
    expect(within(bank).getByText('ING (2 rekeningen)')).toBeInTheDocument();
    expect(within(bank).getByText('Opnieuw koppelen')).toBeInTheDocument();
    expect(document.title).toBe('Instellingen · Fin OS');
  });

  it('wisselt thema en bedragen verbergen, en ververst op verzoek', async () => {
    const { aanroepen } = mockFetch({
      ...basis,
      '/api/gezondheid': { json: gezondheid() },
      '/api/vernieuw': { json: { ok: true, fout: null, geladen: '2026-09-30T07:00:00.000Z' } },
    });
    const gebruiker = userEvent.setup();
    await renderApp('/instellingen');
    const weergave = await screen.findByRole('region', { name: 'Weergave' });
    await gebruiker.click(within(weergave).getByRole('switch', { name: 'Donker thema' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await gebruiker.click(within(weergave).getByRole('switch', { name: /Bedragen verbergen/ }));
    expect(within(weergave).getByRole('switch', { name: /Bedragen verbergen/ })).toBeChecked();
    await gebruiker.click(screen.getByRole('button', { name: 'Nu verversen' }));
    await waitFor(() => expect(aanroepen.some((a) => a.pad === '/api/vernieuw')).toBe(true));
    expect(await screen.findByText('Gegevens ververst.')).toBeInTheDocument();
  });
});
