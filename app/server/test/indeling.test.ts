import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STANDAARD_INDELING } from '../src/domein/indeling';
import { IndelingOpslag } from '../src/indelingopslag';
import { rekening, wereld } from './hulp';

const snapshot = () => {
  const s = wereld([]);
  s.accounts.push(rekening('pp', 'PayPal', { offbudget: true }));
  return s;
};

describe('de rekeningindeling', () => {
  it('gebruikt de standaard zolang er niets bewaard is, ook vertaald naar id', () => {
    const opslag = new IndelingOpslag(null);
    expect(opslag.bron).toBe('standaard');
    expect(opslag.voor(snapshot())).toBe(STANDAARD_INDELING);
    expect(opslag.opId(snapshot())).toEqual({
      betalen: ['hoofd', 'betaal'],
      potten: ['buffer'],
      kaart: 'kaart',
      verborgen: ['pp'],
    });
  });

  it('bewaart op id, zodat een andere naam niets verschuift', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'indeling-'));
    const pad = path.join(map, 'indeling.json');
    const opslag = new IndelingOpslag(pad);
    opslag.bewaar({ betalen: ['betaal'], potten: ['buffer', 'weg'], kaart: null, verborgen: ['hoofd'] });
    expect(opslag.versie).toBe(1);
    const s = snapshot();
    const buffer = s.accounts.find((a) => a.id === 'buffer');
    if (buffer) buffer.name = 'Noodpot';
    const i = new IndelingOpslag(pad).voor(s);
    expect(i.betalen).toEqual(['Betaalrekening']);
    expect(i.potten).toEqual(['Noodpot']);
    expect(i.kaart).toBe('');
    expect([...i.verborgen]).toEqual(['Hoofdrekening']);
    expect(fs.readdirSync(map)).toEqual(['indeling.json']);
  });

  it('valt bij een onleesbaar bestand terug op de standaard en schrijft er niet overheen', () => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'indeling-'));
    const pad = path.join(map, 'indeling.json');
    fs.writeFileSync(pad, '{kapot');
    const opslag = new IndelingOpslag(pad);
    expect(opslag.probleem).toMatch(/niet te lezen/);
    expect(opslag.voor(snapshot())).toBe(STANDAARD_INDELING);
    expect(() => opslag.bewaar({ betalen: [], potten: [], kaart: null, verborgen: [] })).toThrow(/niet te lezen/);
    expect(fs.readFileSync(pad, 'utf8')).toBe('{kapot');
  });
});
