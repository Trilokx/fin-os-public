import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { opslag } from './opslag';
import { usePrivacy, useThema, zetPrivacy, zetThema } from './weergave';

describe('thema', () => {
  it('leest het thema van het document en wisselt het, met onthouden', () => {
    document.documentElement.dataset.theme = 'light';
    const { result } = renderHook(() => useThema());
    expect(result.current.thema).toBe('light');
    act(() => result.current.wissel());
    expect(result.current.thema).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(opslag.lees('finos-thema')).toBe('dark');
  });

  it('werkt gewoon door als opslag geblokkeerd is', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('geblokkeerd');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('geblokkeerd');
    });
    expect(() => act(() => zetThema('dark'))).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(opslag.lees('finos-thema')).toBeNull();
  });
});

describe('privacy', () => {
  it('zet bedragen verborgen en weer zichtbaar', () => {
    const { result } = renderHook(() => usePrivacy());
    expect(result.current.verborgen).toBe(false);
    act(() => result.current.wissel());
    expect(result.current.verborgen).toBe(true);
    expect(document.documentElement.dataset.privacy).toBe('aan');
    expect(opslag.lees('finos-privacy')).toBe('1');
    act(() => zetPrivacy(false));
    expect(result.current.verborgen).toBe(false);
    expect(document.documentElement.dataset.privacy).toBeUndefined();
  });
});
