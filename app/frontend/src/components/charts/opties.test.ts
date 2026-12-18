import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { maakDashboard } from '../../test/hulp';
import { type Kleuren, metAlpha } from './kleuren';
import { geldVerloopOptie, kasstroomOptie, mooieAs, tempoOptie } from './opties';
import { aandeelProcent, aandeelTekst } from './Samenstelling';
import { tabelPunten } from './VerloopKaart';

const k: Kleuren = {
  font: 'Geist',
  ink: '#111111',
  ink2: '#222222',
  ink3: '#333333',
  surface: '#ffffff',
  line: '#eeeeee',
  grid: '#dddddd',
  axis: '#cccccc',
  hover: '#f0f0f0',
  in: '#00aa00',
  inInk: '#007700',
  out: '#ee6600',
  series: '#2a78d6',
  n2: '#888888',
  n3: '#aaaaaa',
  reeks: ['#k1', '#k2', '#k3', '#k4', '#k5', '#k6', '#k7'],
};
const basis = { k, verberg: false, stil: true };

interface Optie {
  series: Array<{ name?: string; data: number[]; markLine?: unknown }>;
  tooltip: { formatter: (params: unknown) => string };
  xAxis: { axisLabel: { interval: number | ((i: number) => boolean); formatter: (v: string, i: number) => string } };
  yAxis: { max?: number; interval?: number; axisLabel: { show?: boolean } };
}
const als = (o: unknown) => o as Optie;
const NB = ' ';

describe('mooieAs', () => {
  it('kiest een bovengrens en stap op ronde getallen', () => {
    expect(mooieAs(377_400)).toEqual({ max: 400_000, interval: 100_000 });
    expect(mooieAs(281_400)).toEqual({ max: 300_000, interval: 100_000 });
    expect(mooieAs(4_200)).toEqual({ max: 5_000, interval: 1_000 });
    expect(mooieAs(1_000_000)).toEqual({ max: 1_000_000, interval: 200_000 });
  });

  it('geeft bij niets of iets negatiefs een bruikbare as', () => {
    expect(mooieAs(0)).toEqual({ max: 1, interval: 1 });
    expect(mooieAs(-5)).toEqual({ max: 1, interval: 1 });
    expect(mooieAs(Number.NaN)).toEqual({ max: 1, interval: 1 });
  });

  it('de bovengrens is nooit lager dan de invoer en een heel aantal stappen', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2_000_000_000 }), (max) => {
        const r = mooieAs(max);
        expect(r.max).toBeGreaterThanOrEqual(max);
        expect(r.interval).toBeGreaterThan(0);
        const stappen = r.max / r.interval;
        expect(Math.abs(stappen - Math.round(stappen))).toBeLessThan(1e-9);
        expect(stappen).toBeLessThanOrEqual(6);
      }),
    );
  });
});

describe('aandeel', () => {
  it('rondt af op een geheel procent', () => {
    expect(aandeelProcent(600, 1_000)).toBe(60);
    expect(aandeelProcent(1, 1_000)).toBe(0);
    expect(aandeelProcent(5, 0)).toBe(0);
  });

  it('zegt "<1%" voor een deel dat er wel is maar op nul afrondt', () => {
    expect(aandeelTekst(1, 1_000)).toBe('<1%');
    expect(aandeelTekst(600, 1_000)).toBe('60%');
    expect(aandeelTekst(0, 1_000)).toBe('0%');
  });
});

describe('tabelPunten', () => {
  const dagen = (van: string, aantal: number) =>
    Array.from({ length: aantal }, (_, i) => ({
      d: new Date(Date.parse(`${van}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
      v: i,
    }));

  it('neemt bij een korte periode elke week, met altijd het eerste en het laatste punt', () => {
    const punten = dagen('2026-09-01', 30);
    const gekozen = tabelPunten(punten);
    expect(gekozen[0]).toEqual(punten[0]);
    expect(gekozen.at(-1)).toEqual(punten.at(-1));
    expect(gekozen.map((p) => p.d)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-09',
      '2026-09-16',
      '2026-09-23',
      '2026-09-30',
    ]);
  });

  it('neemt bij een lange periode het einde van elke maand', () => {
    const punten = dagen('2026-06-23', 100);
    const gekozen = tabelPunten(punten).map((p) => p.d);
    expect(gekozen).toContain('2026-06-30');
    expect(gekozen).toContain('2026-07-31');
    expect(gekozen).toContain('2026-08-31');
    expect(gekozen[0]).toBe('2026-06-23');
    expect(gekozen.at(-1)).toBe('2026-09-30');
  });

  it('is leeg zonder punten en heeft één punt bij één punt', () => {
    expect(tabelPunten([])).toEqual([]);
    expect(tabelPunten([{ d: '2026-09-30', v: 5 }])).toEqual([{ d: '2026-09-30', v: 5 }]);
  });
});

describe('metAlpha', () => {
  it('zet hex om naar rgba en laat andere kleuren met rust', () => {
    expect(metAlpha('#2a78d6', 0.5)).toBe('rgba(42,120,214,0.5)');
    expect(metAlpha('rgba(1,2,3,.4)', 0.9)).toBe('rgba(1,2,3,.4)');
  });
});

describe('geldVerloopOptie', () => {
  const punten = maakDashboard().geldOpRekeningen?.punten ?? [];

  it('bevat één reeks met alle punten', () => {
    const o = als(geldVerloopOptie({ ...basis, data: punten }));
    expect(o.series).toHaveLength(1);
    expect(o.series[0]?.data).toEqual(punten.map((p) => p.v));
  });

  it('zet bij een lange periode labels op maandbegin, met de korte maandnaam', () => {
    const o = als(geldVerloopOptie({ ...basis, data: punten }));
    const interval = o.xAxis.axisLabel.interval as (i: number) => boolean;
    const zichtbaar = punten.map((_, i) => i).filter(interval);
    expect(zichtbaar.length).toBeGreaterThan(0);
    for (const i of zichtbaar) expect(punten[i]?.d.endsWith('-01')).toBe(true);
    expect(o.xAxis.axisLabel.formatter('2026-08-01', 0)).toBe('aug');
  });

  it('noemt bij een korte periode dag en maand', () => {
    const o = als(geldVerloopOptie({ ...basis, data: punten.slice(-20) }));
    expect(o.xAxis.axisLabel.formatter('2026-09-01', 0)).toBe('1 sep');
  });

  it('toont in de tooltip dag, naam en bedrag; verborgen bedragen worden bolletjes', () => {
    const o = als(geldVerloopOptie({ ...basis, data: punten }));
    const tekst = o.tooltip.formatter([{ dataIndex: 5 }]);
    expect(tekst).toContain('Op je rekeningen');
    expect(tekst).toContain(`€${NB}`);
    const verborgen = als(geldVerloopOptie({ ...basis, verberg: true, data: punten }));
    expect(verborgen.tooltip.formatter([{ dataIndex: 5 }])).toContain('•••');
    expect(verborgen.tooltip.formatter([{ dataIndex: 5 }])).not.toContain('€');
    expect(verborgen.yAxis.axisLabel.show).toBe(false);
  });
});

describe('tempoOptie', () => {
  const d = maakDashboard();
  const args = { ...basis, tempo: d.dezeMaand.tempo, maand: d.dezeMaand.maand, inkomen: d.dezeMaand.inkomen };

  it('heeft een reeks voor deze maand en een voor het gemiddelde', () => {
    const o = als(tempoOptie(args));
    expect(o.series.map((s) => s.name)).toEqual(['Gemiddelde', 'Deze maand']);
    expect(o.series[1]?.data).toHaveLength(d.dezeMaand.tempo.dagNu);
  });

  it('laat de gemiddelde-lijn weg als er geen gemiddelde bekend is', () => {
    const o = als(tempoOptie({ ...args, tempo: { ...args.tempo, gemiddelde: null, gemiddeldeMaanden: 0 } }));
    expect(o.series.map((s) => s.name)).toEqual(['Deze maand']);
  });

  it('tekent de inkomenslijn alleen als er inkomen is: nul is hier onbekend, geen bedrag', () => {
    expect(als(tempoOptie(args)).series.at(-1)?.markLine).toBeDefined();
    expect(als(tempoOptie({ ...args, inkomen: 0 })).series.at(-1)?.markLine).toBeUndefined();
  });

  it('kiest een as die de hoogste waarde omvat en op ronde getallen eindigt', () => {
    const o = als(tempoOptie(args));
    const hoogste = Math.max(...args.tempo.dezeMaand, ...(args.tempo.gemiddelde ?? []), args.inkomen);
    expect(o.yAxis.max).toBeGreaterThanOrEqual(hoogste);
    expect(o.yAxis.max).toBe(mooieAs(hoogste).max);
  });

  it('zegt in de tooltip of je onder of boven het gemiddelde zit', () => {
    const o = als(tempoOptie(args));
    const tekst = o.tooltip.formatter([{ dataIndex: 4 }]);
    expect(tekst).toContain('Deze maand');
    expect(tekst).toContain('Gemiddeld');
    expect(tekst).toMatch(/Onder gemiddeld|Boven gemiddeld/);
  });
});

describe('kasstroomOptie', () => {
  const maanden = maakDashboard().kasstroom.maanden;

  it('heeft een reeks voor binnen en een voor uit, met een waarde per maand', () => {
    const o = als(kasstroomOptie({ ...basis, maanden }));
    expect(o.series.map((s) => s.name)).toEqual(['Binnen', 'Uit']);
    expect(o.series[0]?.data).toEqual(maanden.map((m) => m.in));
    expect(o.series[1]?.data).toEqual(maanden.map((m) => m.uit));
  });

  it('zet de lopende maand vet, en op een smal scherm alleen de beginletter', () => {
    const breed = als(kasstroomOptie({ ...basis, maanden }));
    expect(breed.xAxis.axisLabel.formatter('2026-08', 1)).toBe('aug');
    expect(breed.xAxis.axisLabel.formatter('2026-09', 2)).toBe('{nu|sep}');
    const smal = als(kasstroomOptie({ ...basis, maanden, smal: true }));
    expect(smal.xAxis.axisLabel.formatter('2026-08', 1)).toBe('a');
    expect(smal.xAxis.axisLabel.formatter('2026-09', 2)).toBe('{nu|s}');
  });

  it('noemt in de tooltip over of tekort, met teken', () => {
    const o = als(kasstroomOptie({ ...basis, maanden }));
    expect(o.tooltip.formatter([{ dataIndex: 0 }])).toContain('Tekort');
    expect(o.tooltip.formatter([{ dataIndex: 0 }])).toContain(`−€${NB}200`);
    expect(o.tooltip.formatter([{ dataIndex: 2 }])).toContain('Over');
    expect(o.tooltip.formatter([{ dataIndex: 2 }])).toContain('(lopend)');
  });
});
