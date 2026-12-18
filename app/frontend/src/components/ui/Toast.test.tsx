import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DUUR_MS, Toaster, toon } from './Toast';

describe('meldingen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('laat een gewone melding na korte tijd verdwijnen', () => {
    render(<Toaster />);
    act(() => toon('Gegevens ververst.'));
    expect(screen.getByText('Gegevens ververst.')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(DUUR_MS.gewoon));
    expect(screen.queryByText('Gegevens ververst.')).not.toBeInTheDocument();
  });

  it('geeft een melding met "Ongedaan maken" ruim de tijd', () => {
    render(<Toaster />);
    act(() => toon('1 transactie ingedeeld als Huur', { actie: { label: 'Ongedaan maken', onClick: () => {} } }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(DUUR_MS.metActie - 10_000));
    expect(screen.queryByRole('button', { name: 'Ongedaan maken' })).not.toBeInTheDocument();
  });

  it('pauzeert zolang de muis erop staat of de knop focus heeft, en telt daarna verder', () => {
    render(<Toaster />);
    act(() => toon('Regel gemaakt', { actie: { label: 'Ongedaan maken', onClick: () => {} } }));
    const knop = screen.getByRole('button', { name: 'Ongedaan maken' });
    act(() => vi.advanceTimersByTime(15_000));
    fireEvent.mouseEnter(knop.parentElement as HTMLElement);
    act(() => vi.advanceTimersByTime(60_000));
    expect(knop).toBeInTheDocument();
    fireEvent.mouseLeave(knop.parentElement as HTMLElement);
    fireEvent.focusIn(knop);
    act(() => vi.advanceTimersByTime(60_000));
    expect(knop).toBeInTheDocument();
    fireEvent.focusOut(knop);
    act(() => vi.advanceTimersByTime(DUUR_MS.metActie - 15_000 - 1));
    expect(knop).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('button', { name: 'Ongedaan maken' })).not.toBeInTheDocument();
  });

  it('sluit de melding na een klik op de actie', () => {
    const actie = vi.fn();
    render(<Toaster />);
    act(() => toon('Rekening toevoegen: gelukt.', { actie: { label: 'Ongedaan maken', onClick: actie } }));
    fireEvent.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
    expect(actie).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Rekening toevoegen: gelukt.')).not.toBeInTheDocument();
  });
});
