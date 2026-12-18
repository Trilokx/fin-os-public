import { describe, expect, it } from 'vitest';
import type { ActualBron, CategorieWijziging } from '../src/bron';
import type { Snapshot } from '../src/domein/types';
import { Gegevens } from '../src/gegevens';
import { boeking, wereld } from './hulp';

class TestBron implements ActualBron {
  async maakRekening(): Promise<string> {
    throw new Error('Niet gebruikt in deze test');
  }
  async wijzigRekening(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderRekening(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async voegBoeking(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderBoeking(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async alleRegels(): Promise<never[]> {
    return [];
  }
  async zetRegel(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async herstelRegel(): Promise<string> {
    throw new Error('Niet gebruikt in deze test');
  }
  async importeer(): Promise<never> {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetVelden(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetCategorieenOm(): Promise<Record<string, string>> {
    throw new Error('Niet gebruikt in deze test');
  }
  async maakSchema(): Promise<string> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderSchema(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async maakCategorie(): Promise<{ categorieId: string; groepId: string }> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verwijderCategorie(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  async verbergCategorie(): Promise<void> {
    throw new Error('Niet gebruikt in deze test');
  }
  aanroepen: string[] = [];
  verbindFout: Error | null = null;
  laadFout: Error | null = null;
  stand: Snapshot = wereld([boeking('hoofd', '2026-09-01', 100)]);
  vertraging = 0;

  async verbind() {
    this.aanroepen.push('verbind');
    if (this.verbindFout) throw this.verbindFout;
  }
  async laad() {
    this.aanroepen.push('laad-start');
    if (this.vertraging) await new Promise((r) => setTimeout(r, this.vertraging));
    this.aanroepen.push('laad-einde');
    if (this.laadFout) throw this.laadFout;
    return structuredClone(this.stand);
  }
  async zetCategorie(id: string, categorie: string | null) {
    this.aanroepen.push(`zet ${id} ${categorie}`);
  }
  async zetCategorieen(wijzigingen: readonly CategorieWijziging[]) {
    this.aanroepen.push(`batch ${wijzigingen.map((w) => `${w.id}=${w.categorie}`).join(',')}`);
  }
  async zetNotities() {}
  async zetBudgetSoort() {
    throw new Error('Niet gebruikt in deze test');
  }
  async zetBudgetBedragen() {
    throw new Error('Niet gebruikt in deze test');
  }
  async regels() {
    return [];
  }
  async maakRegel(tekst: string, categorieId: string) {
    this.aanroepen.push(`regel ${tekst} ${categorieId}`);
    return 'regel-1';
  }
  async verwijderRegel(id: string) {
    this.aanroepen.push(`verwijder ${id}`);
  }
}

const NU = new Date('2026-09-30T10:00:00Z');
const maak = (bron = new TestBron()) => ({ bron, gegevens: new Gegevens(bron, { nu: () => NU }) });

describe('Gegevens', () => {
  it('heeft niets voordat er geladen is', () => {
    const { gegevens } = maak();
    expect(gegevens.huidig).toBeNull();
    expect(gegevens.fout).toBeNull();
  });

  it('verbindt één keer en laadt daarna telkens opnieuw', async () => {
    const { bron, gegevens } = maak();
    await gegevens.ververs();
    await gegevens.ververs();
    expect(bron.aanroepen.filter((a) => a === 'verbind')).toHaveLength(1);
    expect(bron.aanroepen.filter((a) => a === 'laad-einde')).toHaveLength(2);
    expect(gegevens.huidig?.geladen).toEqual(NU);
  });

  it('geeft dezelfde versie bij gelijke inhoud en een andere bij een wijziging', async () => {
    const { bron, gegevens } = maak();
    await gegevens.ververs();
    const eerste = gegevens.huidig?.versie;
    await gegevens.ververs();
    expect(gegevens.huidig?.versie).toBe(eerste);
    bron.stand = wereld([boeking('hoofd', '2026-09-01', 101)]);
    await gegevens.ververs();
    expect(gegevens.huidig?.versie).not.toBe(eerste);
  });

  it('houdt bij een mislukte verversing de vorige stand vast en onthoudt de fout', async () => {
    const { bron, gegevens } = maak();
    await gegevens.ververs();
    const goed = gegevens.huidig;
    bron.laadFout = new Error('Actual reageert niet');
    await expect(gegevens.ververs()).rejects.toThrow('Actual reageert niet');
    expect(gegevens.huidig).toBe(goed);
    expect(gegevens.fout).toBe('Actual reageert niet');
    bron.laadFout = null;
    await gegevens.ververs();
    expect(gegevens.fout).toBeNull();
  });

  it('probeert opnieuw te verbinden na een mislukte verbinding', async () => {
    const { bron, gegevens } = maak();
    bron.verbindFout = new Error('geen verbinding');
    await expect(gegevens.ververs()).rejects.toThrow('geen verbinding');
    expect(gegevens.huidig).toBeNull();
    bron.verbindFout = null;
    await gegevens.ververs();
    expect(gegevens.huidig).not.toBeNull();
    expect(bron.aanroepen.filter((a) => a === 'verbind')).toHaveLength(2);
  });

  it('voert bewerkingen na elkaar uit: een tweede begint pas als de eerste klaar is', async () => {
    const { bron, gegevens } = maak();
    bron.vertraging = 20;
    await Promise.all([gegevens.ververs(), gegevens.ververs()]);
    expect(bron.aanroepen.filter((a) => a.startsWith('laad'))).toEqual([
      'laad-start',
      'laad-einde',
      'laad-start',
      'laad-einde',
    ]);
  });

  it('een mislukte bewerking houdt de wachtrij niet tegen', async () => {
    const { bron, gegevens } = maak();
    bron.laadFout = new Error('stuk');
    await expect(gegevens.ververs()).rejects.toThrow('stuk');
    bron.laadFout = null;
    await expect(gegevens.ververs()).resolves.toBeUndefined();
  });

  it('schrijft een categorie en laadt daarna opnieuw', async () => {
    const { bron, gegevens } = maak();
    await gegevens.ververs();
    bron.aanroepen.length = 0;
    await gegevens.zetCategorie('t1', 'c-eten');
    expect(bron.aanroepen).toEqual(['zet t1 c-eten', 'laad-start', 'laad-einde']);
  });

  it('start met laden en laat een storing bij het starten de server niet stoppen', async () => {
    const { bron, gegevens } = maak();
    bron.verbindFout = new Error('nog niet klaar');
    await expect(gegevens.start()).resolves.toBeUndefined();
    expect(gegevens.fout).toBe('nog niet klaar');
    gegevens.stop();
  });
});

describe('een Actual die niet meer antwoordt', () => {
  it('geeft het lezen na de limiet op, meldt het, en laat de wachtrij doorgaan', async () => {
    const bron = new TestBron();
    let hangen = true;
    const laad = bron.laad.bind(bron);
    bron.laad = () => (hangen ? new Promise<never>(() => {}) : laad());
    const g = new Gegevens(bron, { laadLimietMs: 20 });
    await expect(g.ververs()).rejects.toThrow(/langer dan 0 seconden/);
    expect(g.fout).toMatch(/langer dan/);
    hangen = false;
    await g.ververs();
    expect(g.huidig).not.toBeNull();
    // Na het opgeven opnieuw verbonden.
    expect(bron.aanroepen.filter((a) => a === 'verbind')).toHaveLength(2);
  });
});
