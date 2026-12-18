import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type GroepInvoer, Wijzigingslog } from '../src/wijzigingslog';

const groep = (omschrijving: string): GroepInvoer => ({
  omschrijving,
  wijzigingen: [
    { transactie: 't1', naam: 'Albert Heijn', datum: '2026-09-10', bedrag: -1_000, voor: null, na: 'c-eten' },
  ],
  regel: null,
});

describe('Wijzigingslog', () => {
  let map: string;
  let bestand: string;
  let teller: number;
  const klok = () => new Date(Date.UTC(2026, 8, 30, 10, 0, teller++));

  beforeEach(() => {
    map = fs.mkdtempSync(path.join(os.tmpdir(), 'finos-log-'));
    bestand = path.join(map, 'diep', 'in', 'wijzigingen.jsonl');
    teller = 0;
  });
  afterEach(() => fs.rmSync(map, { recursive: true, force: true }));

  it('legt een wijziging vast met een nummer en een tijdstip', () => {
    const log = new Wijzigingslog(null, klok);
    const g = log.noteer(groep('Eén'));
    expect(g.id).toMatch(/^w-[0-9a-f]{8}$/);
    expect(g.tijd).toBe('2026-09-30T10:00:00.000Z');
    expect(g.teruggedraaid).toBeNull();
    expect(log.groep(g.id)).toEqual(g);
    expect(log.groep('w-bestaatniet')).toBeUndefined();
  });

  it('geeft de nieuwste eerst en kent een limiet', () => {
    const log = new Wijzigingslog(null, klok);
    const a = log.noteer(groep('a'));
    const b = log.noteer(groep('b'));
    const c = log.noteer(groep('c'));
    expect(log.recent(10).map((g) => g.id)).toEqual([c.id, b.id, a.id]);
    expect(log.recent(2).map((g) => g.id)).toEqual([c.id, b.id]);
  });

  it('zet bij hetzelfde tijdstip de laatst genoteerde wijziging bovenaan', () => {
    const log = new Wijzigingslog(null, () => new Date(Date.UTC(2026, 8, 30, 12)));
    const a = log.noteer(groep('a'));
    const b = log.noteer(groep('b'));
    expect(log.recent(10).map((g) => g.id)).toEqual([b.id, a.id]);
  });

  it('onthoudt wat teruggedraaid is', () => {
    const log = new Wijzigingslog(null, klok);
    const g = log.noteer(groep('a'));
    log.zetTeruggedraaid(g.id);
    expect(log.groep(g.id)?.teruggedraaid).toBe('2026-09-30T10:00:01.000Z');
    // Een onbekend nummer is geen fout: er valt niets vast te leggen.
    expect(() => log.zetTeruggedraaid('w-bestaatniet')).not.toThrow();
  });

  it('bewaart alles in een bestand en leest het bij het opstarten terug, ook wat teruggedraaid is', () => {
    const eerste = new Wijzigingslog(bestand, klok);
    const a = eerste.noteer(groep('a'));
    const b = eerste.noteer({ ...groep('b'), regel: { id: 'regel-1', tekst: 'albert', categorie: 'Boodschappen' } });
    eerste.zetTeruggedraaid(a.id);

    const opnieuw = new Wijzigingslog(bestand, klok);
    expect(opnieuw.problemen).toEqual([]);
    expect(opnieuw.groep(a.id)).toEqual(eerste.groep(a.id));
    expect(opnieuw.groep(a.id)?.teruggedraaid).not.toBeNull();
    expect(opnieuw.groep(b.id)?.regel).toEqual({ id: 'regel-1', tekst: 'albert', categorie: 'Boodschappen' });
    expect(opnieuw.groep(b.id)?.teruggedraaid).toBeNull();
    // Het bestand groeit alleen aan: drie regels, één per gebeurtenis.
    expect(fs.readFileSync(bestand, 'utf8').trim().split('\n')).toHaveLength(3);
  });

  it('bewaart ook een notitiewijziging, met de exacte oude en nieuwe tekst', () => {
    const eerste = new Wijzigingslog(bestand, klok);
    const g = eerste.noteer({
      omschrijving: 'Albert Heijn telt niet mee in gemiddelden',
      wijzigingen: [
        {
          transactie: 't1',
          veld: 'notitie',
          naam: 'Albert Heijn',
          datum: '2026-09-10',
          bedrag: -1_000,
          voor: '  x ',
          na: 'x #eenmalig',
        },
      ],
      regel: null,
    });
    expect(new Wijzigingslog(bestand, klok).groep(g.id)?.wijzigingen[0]).toMatchObject({
      veld: 'notitie',
      voor: '  x ',
      na: 'x #eenmalig',
    });
  });

  it('bewaart een budgetwijziging: eerst het voornemen, dan de precieze bedragen', () => {
    const eerste = new Wijzigingslog(bestand, klok);
    const g = eerste.noteer({
      omschrijving: 'Budget in Actual gezet',
      wijzigingen: [],
      regel: null,
      budget: { soortVoor: 'envelope', soortNa: 'tracking', bedragen: [] },
    });
    eerste.bevestigBudget(g.id, {
      soortVoor: 'envelope',
      soortNa: 'tracking',
      bedragen: [{ maand: '2026-10', categorie: 'c-1', voor: 0, na: 12_500 }],
    });
    expect(new Wijzigingslog(bestand, klok).groep(g.id)?.budget).toEqual({
      soortVoor: 'envelope',
      soortNa: 'tracking',
      bedragen: [{ maand: '2026-10', categorie: 'c-1', voor: 0, na: 12_500 }],
    });
  });

  it('maakt de map zelf aan en begint zonder bestand met een leeg log', () => {
    const log = new Wijzigingslog(bestand, klok);
    expect(log.recent(10)).toEqual([]);
    expect(fs.existsSync(path.dirname(bestand))).toBe(true);
  });

  it('slaat een onleesbare regel over en meldt dat, zonder de rest te verliezen', () => {
    const eerste = new Wijzigingslog(bestand, klok);
    const a = eerste.noteer(groep('a'));
    fs.appendFileSync(bestand, '{"t":"groep","id":"w-half\n', 'utf8');
    const b = eerste.noteer(groep('b'));

    const opnieuw = new Wijzigingslog(bestand, klok);
    expect(opnieuw.problemen).toEqual(['regel 2 van het wijzigingslog is onleesbaar']);
    expect(opnieuw.groep(a.id)).toBeDefined();
    expect(opnieuw.groep(b.id)).toBeDefined();
  });

  it('kent een log met alleen een terugdraai-regel zonder wijziging erbij niet als wijziging', () => {
    fs.mkdirSync(path.dirname(bestand), { recursive: true });
    fs.writeFileSync(
      bestand,
      `${JSON.stringify({ t: 'terug', id: 'w-weg', tijd: '2026-09-30T10:00:00.000Z' })}\n`,
      'utf8',
    );
    const log = new Wijzigingslog(bestand, klok);
    expect(log.recent(10)).toEqual([]);
    expect(log.problemen).toEqual([]);
  });
});
