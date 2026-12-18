import { describe, expect, it } from 'vitest';
import { koppelWederzijds } from '../src/domein/koppelen';

const k = (id: string, datum: string, bedrag = -1_000) => ({ id, datum, bedrag });

describe('wederzijds beste koppeling', () => {
  it('koppelt een paar dat elkaars enige beste kandidaat is, met het verschil in dagen', () => {
    const u = koppelWederzijds([k('a', '2026-09-10')], [k('x', '2026-09-08')], 7);
    expect(u.paren.get('a')).toEqual({ met: 'x', dagen: -2 });
    expect(u.twijfel.size).toBe(0);
  });

  it('kiest niet als twee kandidaten even dichtbij liggen', () => {
    const u = koppelWederzijds([k('a', '2026-09-10')], [k('x', '2026-09-09'), k('y', '2026-09-11')], 7);
    expect(u.paren.size).toBe(0);
    expect(u.twijfel.get('a')).toEqual({ kandidaten: ['x', 'y'], reden: 'even-dichtbij' });
  });

  it('koppelt niet als de kandidaat een andere afschrijving liever heeft', () => {
    // b en a willen allebei x; x ligt dichter bij b. a blijft over met x als enige kandidaat, maar x is al weg.
    const u = koppelWederzijds([k('a', '2026-09-01'), k('b', '2026-09-05')], [k('x', '2026-09-06')], 7);
    expect(u.paren.get('b')).toEqual({ met: 'x', dagen: 1 });
    expect(u.paren.has('a')).toBe(false);
    expect(u.twijfel.has('a')).toBe(false);
  });

  it('noemt het twijfel als twee afschrijvingen even ver van één betaling liggen', () => {
    const u = koppelWederzijds([k('a', '2026-09-04'), k('b', '2026-09-08')], [k('x', '2026-09-06')], 7);
    expect(u.paren.size).toBe(0);
    expect(u.twijfel.get('a')).toEqual({ kandidaten: ['x'], reden: 'andere-is-beter' });
    expect(u.twijfel.get('b')).toEqual({ kandidaten: ['x'], reden: 'andere-is-beter' });
  });

  it('lost ketens op: na het eerste paar valt de concurrentie weg', () => {
    // a-x is zeker; daarna is b-y de enige mogelijkheid voor beide.
    const u = koppelWederzijds(
      [k('a', '2026-09-10'), k('b', '2026-09-12')],
      [k('x', '2026-09-10'), k('y', '2026-09-16')],
      7,
    );
    expect(u.paren.get('a')?.met).toBe('x');
    expect(u.paren.get('b')?.met).toBe('y');
  });

  it('negeert ander bedrag en alles buiten het venster', () => {
    const u = koppelWederzijds([k('a', '2026-09-10')], [k('x', '2026-09-10', -999), k('y', '2026-09-20')], 7);
    expect(u.paren.size).toBe(0);
    expect(u.twijfel.size).toBe(0);
  });
});
