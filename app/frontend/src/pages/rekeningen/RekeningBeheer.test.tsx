import type { Rekening } from '@finos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Toaster } from '../../components/ui/Toast';
import { maakRekeningDetail, mockFetch } from '../../test/hulp';
import { RekeningBeheer } from './RekeningBeheer';

function toonBeheer(rekening?: Rekening, onGesloten?: () => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RekeningBeheer
        {...(rekening ? { rekening } : {})}
        {...(onGesloten ? { onGesloten } : {})}
        vandaag="2026-09-30"
      />
      <Toaster />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const uitkomst = { groep: 'groep-rekening', rekeningId: 'rek-handmatig', aantal: 1 };
const handmatig = () => ({
  ...maakRekeningDetail().rekening,
  id: 'rek-handmatig',
  naam: 'Eigen rekening',
  bank: null,
  buitenBudget: true,
  saldo: 0,
  beheer: { naam: true, stand: true, sluiten: true },
});

describe('Rekeningbeheer', () => {
  it('toont alleen acties die de server toestaat', () => {
    toonBeheer({ ...handmatig(), beheer: { naam: false, stand: true, sluiten: false } });
    expect(screen.getByRole('button', { name: 'Stand bijwerken' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Naam wijzigen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rekening sluiten' })).not.toBeInTheDocument();
  });

  it('weigert een ongeldig bedrag zonder write', async () => {
    const { aanroepen } = mockFetch({});
    const gebruiker = toonBeheer();
    await gebruiker.click(screen.getByRole('button', { name: 'Rekening toevoegen' }));
    const dialoog = within(screen.getByRole('dialog'));
    await gebruiker.type(dialoog.getByLabelText('Naam'), 'Contant');
    await gebruiker.clear(dialoog.getByLabelText('Beginsaldo in euro'));
    await gebruiker.type(dialoog.getByLabelText('Beginsaldo in euro'), '1,234');
    await gebruiker.click(dialoog.getByRole('button', { name: 'Rekening toevoegen' }));
    expect(screen.getByRole('alert')).toHaveTextContent('geldig bedrag');
    expect(aanroepen).toHaveLength(0);
  });

  it('weigert een datum in de toekomst zonder write', async () => {
    const { aanroepen } = mockFetch({});
    const gebruiker = toonBeheer(handmatig());
    await gebruiker.click(screen.getByRole('button', { name: 'Stand bijwerken' }));
    const dialoog = within(screen.getByRole('dialog'));
    fireEvent.change(dialoog.getByLabelText('Datum'), { target: { value: '2026-10-01' } });
    await gebruiker.click(dialoog.getByRole('button', { name: 'Stand bijwerken' }));
    expect(screen.getByRole('alert')).toHaveTextContent('uiterlijk vandaag');
    expect(aanroepen).toHaveLength(0);
  });

  it('behoudt het formulier en toont een afwijzing door de server', async () => {
    mockFetch({
      '/api/rekeningen/rek-handmatig/sluiten': {
        status: 409,
        json: { fout: 'Deze rekening heeft toekomstige boekingen.' },
      },
    });
    const gebruiker = toonBeheer(handmatig());
    await gebruiker.click(screen.getByRole('button', { name: 'Rekening sluiten' }));
    await gebruiker.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rekening sluiten' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('toekomstige boekingen');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('voegt toe met signed centen en maakt undo bereikbaar na het sluiten van de dialoog', async () => {
    const { aanroepen } = mockFetch({
      '/api/rekeningen': { json: uitkomst },
      '/api/wijzigingen/groep-rekening/terugdraaien': {
        json: { teruggedraaid: 1, overgeslagen: 0, regelVerwijderd: false },
      },
    });
    const gebruiker = toonBeheer();
    await gebruiker.click(screen.getByRole('button', { name: 'Rekening toevoegen' }));
    const dialoog = within(screen.getByRole('dialog'));
    await gebruiker.type(dialoog.getByLabelText('Naam'), 'Lening');
    await gebruiker.click(dialoog.getByLabelText('Buiten budget'));
    await gebruiker.clear(dialoog.getByLabelText('Beginsaldo in euro'));
    await gebruiker.type(dialoog.getByLabelText('Beginsaldo in euro'), '-125,50');
    await gebruiker.click(dialoog.getByRole('button', { name: 'Rekening toevoegen' }));
    const undo = await screen.findByRole('button', { name: 'Ongedaan maken' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(undo.closest('[aria-hidden="true"]')).toBeNull();
    expect(JSON.parse(aanroepen[0]?.init?.body as string)).toEqual({
      naam: 'Lening',
      beginsaldo: -12550,
      buitenBudget: true,
      datum: '2026-09-30',
    });
    await gebruiker.click(undo);
    await waitFor(() => expect(aanroepen.some((a) => a.pad.endsWith('/terugdraaien'))).toBe(true));
    expect(await screen.findByText('Teruggedraaid.')).toBeInTheDocument();
  });

  it('stuurt een naam als PATCH en een nieuwe stand als POST', async () => {
    const { aanroepen } = mockFetch({
      '/api/rekeningen/rek-handmatig/naam': { json: { ...uitkomst, groep: null } },
      '/api/rekeningen/rek-handmatig/stand': { json: { ...uitkomst, groep: null } },
    });
    const gebruiker = toonBeheer(handmatig());
    await gebruiker.click(screen.getByRole('button', { name: 'Naam wijzigen' }));
    let dialoog = within(screen.getByRole('dialog'));
    await gebruiker.clear(dialoog.getByLabelText('Naam'));
    await gebruiker.type(dialoog.getByLabelText('Naam'), 'Contant');
    await gebruiker.click(dialoog.getByRole('button', { name: 'Naam wijzigen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(aanroepen[0]?.init?.method).toBe('PATCH');
    expect(JSON.parse(aanroepen[0]?.init?.body as string)).toEqual({ naam: 'Contant' });
    await gebruiker.click(screen.getByRole('button', { name: 'Stand bijwerken' }));
    dialoog = within(screen.getByRole('dialog'));
    await gebruiker.clear(dialoog.getByLabelText('Nieuwe stand in euro'));
    await gebruiker.type(dialoog.getByLabelText('Nieuwe stand in euro'), '42,01');
    await gebruiker.click(dialoog.getByRole('button', { name: 'Stand bijwerken' }));
    await waitFor(() => expect(aanroepen).toHaveLength(2));
    expect(aanroepen[1]?.init?.method).toBe('POST');
    expect(JSON.parse(aanroepen[1]?.init?.body as string)).toEqual({ saldo: 4201, datum: '2026-09-30' });
  });

  it('sluit pas na concrete bevestiging en roept de terugnavigatie aan', async () => {
    let gesloten = false;
    const { aanroepen } = mockFetch({
      '/api/rekeningen/rek-handmatig/sluiten': { json: { ...uitkomst, groep: null } },
    });
    const gebruiker = toonBeheer(handmatig(), () => {
      gesloten = true;
    });
    await gebruiker.click(screen.getByRole('button', { name: 'Rekening sluiten' }));
    expect(aanroepen).toHaveLength(0);
    const dialoog = within(screen.getByRole('dialog'));
    expect(dialoog.getByText(/Sluit je rekening “Eigen rekening”/)).toBeInTheDocument();
    await gebruiker.click(dialoog.getByRole('button', { name: 'Rekening sluiten' }));
    await waitFor(() => expect(gesloten).toBe(true));
    expect(JSON.parse(aanroepen[0]?.init?.body as string)).toEqual({});
  });
});
