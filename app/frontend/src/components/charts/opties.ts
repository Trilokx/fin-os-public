/**
 * De opties van de drie dashboardgrafieken, als gewone functies van gegevens
 * en kleuren. Ze bevatten alleen weergave: alle bedragen komen kant-en-klaar
 * van de server.
 *
 * Grafiekregels: dunne markeringen, een lijn van 2 px, staven van hooguit 16 px
 * met 4 px afgeronde top, een subtiel raster, geen tweede as, en bij twee of
 * meer reeksen een legenda (die staat naast de grafiek, in de kaart).
 */
import type {
  Dashboard,
  KasstroomMaand,
  KasstroomPeriode,
  Rapport,
  RapportReeks,
  SaldoPunt,
  Sankey,
} from '@finos/shared';
import type { EChartsCoreOption } from 'echarts/core';
import {
  asBedrag,
  dagEnDatum,
  euro,
  korteDatum,
  maandKort,
  maandNaam,
  periodeKort,
  periodeNaam,
  vakKort,
  vakNaam,
} from '../../lib/format';
import { type Kleuren, metAlpha } from './kleuren';

interface Basis {
  k: Kleuren;
  /** Bedragen verborgen: geen getallen op de assen of in de tooltip. */
  verberg: boolean;
  /** Animaties uit voor wie minder beweging wil. */
  stil: boolean;
}

const VERBORGEN = '•••';
const bedrag = (centen: number, verberg: boolean, dec = false) => (verberg ? VERBORGEN : euro(centen, { dec }));

const blokje = (kleur: string, lijn: boolean) =>
  `<i style="display:inline-block;flex:none;width:${lijn ? 12 : 9}px;height:${lijn ? 3 : 9}px;border-radius:${lijn ? 2 : 3}px;background:${kleur}"></i>`;
const kop = (tekst: string) => `<div style="font-weight:600;margin-bottom:6px">${tekst}</div>`;
const rij = (kleur: string, tekst: string, waarde: string, lijn = false) =>
  `<div style="display:flex;align-items:center;gap:8px;margin-top:4px">${blokje(kleur, lijn)}${tekst}<b style="margin-left:auto;padding-left:16px;font-variant-numeric:tabular-nums;font-weight:600">${waarde}</b></div>`;
const som = (tekst: string, waarde: string) =>
  `<div style="display:flex;margin-top:7px;padding-top:7px;border-top:1px solid rgba(128,128,128,.35)">${tekst}<b style="margin-left:auto;padding-left:16px;font-variant-numeric:tabular-nums;font-weight:600">${waarde}</b></div>`;

const tooltip = (k: Kleuren, pointer: Record<string, unknown>, formatter: (params: unknown) => string) => ({
  trigger: 'axis',
  axisPointer: pointer,
  backgroundColor: k.ink,
  borderWidth: 0,
  padding: [10, 13],
  textStyle: { color: k.surface, fontFamily: k.font, fontSize: 13 },
  extraCssText: 'border-radius:12px;box-shadow:var(--sh-pop);min-width:176px;',
  confine: true,
  transitionDuration: 0.1,
  formatter,
});

const as = (k: Kleuren) => ({
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { color: k.ink3, fontSize: 12, fontFamily: k.font },
});

interface Punt {
  dataIndex: number;
  seriesName: string;
  value: number | undefined;
}
const punten = (params: unknown): Punt[] => (Array.isArray(params) ? (params as Punt[]) : []);

/**
 * Een vriendelijke bovengrens en stapgrootte voor een as die bij 0 begint:
 * 1, 2, 2,5, 5 of 10 keer een macht van tien, met hooguit `stappen` stappen.
 * Zonder dit eindigt de as op een willekeurig getal ("3.774").
 */
export function mooieAs(max: number, stappen = 4): { max: number; interval: number } {
  if (!(max > 0)) return { max: 1, interval: 1 };
  const ruw = max / stappen;
  const macht = 10 ** Math.floor(Math.log10(ruw));
  const f = ruw / macht;
  const interval = (f < 1.5 ? 1 : f < 3 ? 2 : f < 3.5 ? 2.5 : f < 7 ? 5 : 10) * macht;
  return { max: Math.ceil(max / interval) * interval, interval };
}

/* ── Geld op rekeningen: lijn met wash en crosshair ───────────────────────── */

export function geldVerloopOptie({
  data,
  k,
  verberg,
  stil,
  naam = 'Op je rekeningen',
}: Basis & {
  data: readonly SaldoPunt[];
  /** De naam van de reeks in de tooltip. */
  naam?: string;
}): EChartsCoreOption {
  const lang = data.length > 45;
  // Labels op maandbegin (lange periode) of om de paar dagen, niet dichter dan zes punten bij elkaar.
  const zichtbaar = new Set<number>();
  let vorige = -99;
  data.forEach((p, i) => {
    const eerste = p.d.endsWith('-01');
    const ok = lang ? eerste : i % Math.ceil(data.length / 5) === 0;
    if (ok && i - vorige > 6) {
      zichtbaar.add(i);
      vorige = i;
    }
  });
  const laatste = data.at(-1);

  return {
    animation: !stil,
    animationDuration: 700,
    animationEasing: 'cubicOut',
    grid: { left: 4, right: 12, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(k, { type: 'line', lineStyle: { color: k.axis, width: 1 } }, (params) => {
      const p = punten(params)[0];
      const d = p ? data[p.dataIndex] : undefined;
      if (!d) return '';
      return kop(dagEnDatum(d.d)) + rij(k.series, naam, bedrag(d.v, verberg, true));
    }),
    xAxis: {
      type: 'category',
      data: data.map((p) => p.d),
      boundaryGap: false,
      ...as(k),
      axisLabel: {
        ...as(k).axisLabel,
        margin: 12,
        interval: (i: number) => zichtbaar.has(i),
        formatter: (d: string) => (lang ? maandKort(d.slice(0, 7)) : korteDatum(d)),
      },
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitNumber: 3,
      ...as(k),
      axisLabel: verberg ? { show: false } : { ...as(k).axisLabel, formatter: (v: number) => asBedrag(v) },
      splitLine: { lineStyle: { color: k.grid } },
    },
    series: [
      {
        type: 'line',
        data: data.map((p) => p.v),
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 10,
        smooth: 0.3,
        smoothMonotone: 'x',
        lineStyle: { width: 2, color: k.series, cap: 'round', join: 'round' },
        itemStyle: { color: k.series, borderColor: k.surface, borderWidth: 2.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: metAlpha(k.series, 0.22) },
              { offset: 1, color: metAlpha(k.series, 0) },
            ],
          },
        },
        markPoint: laatste
          ? {
              symbol: 'circle',
              symbolSize: 10,
              silent: true,
              label: { show: false },
              itemStyle: { color: k.series, borderColor: k.surface, borderWidth: 2.5 },
              data: [{ coord: [laatste.d, laatste.v] }],
            }
          : undefined,
      },
    ],
  };
}

/* ── Tempo van de maand: cumulatieve uitgaven tegenover het gemiddelde ────── */

export function tempoOptie({
  tempo,
  maand,
  inkomen,
  k,
  verberg,
  stil,
}: Basis & { tempo: Dashboard['dezeMaand']['tempo']; maand: string; inkomen: number }): EChartsCoreOption {
  const dagen = Array.from({ length: tempo.dagenInMaand }, (_, i) => i + 1);
  const maandnaam = maandNaam(maand).split(' ')[0] ?? '';
  const hoogste = mooieAs(Math.max(...tempo.dezeMaand, ...(tempo.gemiddelde ?? []), inkomen));
  const nu = tempo.dezeMaand.at(-1);

  return {
    animation: !stil,
    animationDuration: 700,
    animationEasing: 'cubicOut',
    grid: { left: 4, right: 16, top: 26, bottom: 4, containLabel: true },
    tooltip: tooltip(k, { type: 'line', lineStyle: { color: k.axis, width: 1 } }, (params) => {
      const lijst = punten(params);
      const i = lijst[0]?.dataIndex;
      if (i === undefined) return '';
      const dezeDag = tempo.dezeMaand[i];
      const gemiddeld = tempo.gemiddelde?.[i];
      let html = kop(`${i + 1} ${maandnaam}`);
      if (dezeDag !== undefined) html += rij(k.out, 'Deze maand', bedrag(dezeDag, verberg), true);
      if (gemiddeld !== undefined) html += rij(k.n2, 'Gemiddeld', bedrag(gemiddeld, verberg), true);
      if (dezeDag !== undefined && gemiddeld !== undefined) {
        html += som(
          dezeDag <= gemiddeld ? 'Onder gemiddeld' : 'Boven gemiddeld',
          bedrag(Math.abs(dezeDag - gemiddeld), verberg),
        );
      }
      return html;
    }),
    xAxis: {
      type: 'category',
      data: dagen,
      boundaryGap: false,
      ...as(k),
      axisLabel: {
        ...as(k).axisLabel,
        margin: 12,
        interval: (i: number) => [0, 7, 14, 21, dagen.length - 1].includes(i),
      },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: hoogste.max,
      interval: hoogste.interval,
      ...as(k),
      axisLabel: verberg ? { show: false } : { ...as(k).axisLabel, formatter: (v: number) => asBedrag(v) },
      splitLine: { lineStyle: { color: k.grid } },
    },
    series: [
      ...(tempo.gemiddelde
        ? [
            {
              name: 'Gemiddelde',
              type: 'line',
              data: tempo.gemiddelde,
              showSymbol: false,
              lineStyle: { width: 2, color: k.n2, cap: 'round', join: 'round' },
              itemStyle: { color: k.n2 },
              z: 2,
            },
          ]
        : []),
      {
        name: 'Deze maand',
        type: 'line',
        data: tempo.dezeMaand,
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 10,
        lineStyle: { width: 2.4, color: k.out, cap: 'round', join: 'round' },
        itemStyle: { color: k.out, borderColor: k.surface, borderWidth: 2.5 },
        z: 3,
        markPoint:
          nu === undefined
            ? undefined
            : {
                symbol: 'circle',
                symbolSize: 10,
                silent: true,
                label: { show: false },
                itemStyle: { color: k.out, borderColor: k.surface, borderWidth: 2.5 },
                data: [{ coord: [tempo.dezeMaand.length - 1, nu] }],
              },
        // Het inkomen als vaste lijn: alleen als er al inkomen is (0 is hier onbekend, geen bedrag).
        markLine:
          inkomen > 0
            ? {
                silent: true,
                symbol: 'none',
                animation: false,
                data: [{ yAxis: inkomen }],
                lineStyle: { color: k.in, width: 1.5, opacity: 0.75, type: 'solid' },
                label: {
                  position: 'insideEndTop',
                  formatter: verberg ? 'Inkomen' : `Inkomen ${euro(inkomen, { dec: false })}`,
                  color: k.inInk,
                  fontWeight: 600,
                  fontSize: 12,
                  fontFamily: k.font,
                },
              }
            : undefined,
      },
    ],
  };
}

/* ── Kasstroom: staven binnen en uit per maand ────────────────────────────── */

export function kasstroomOptie({
  maanden,
  k,
  verberg,
  stil,
  smal = false,
}: Basis & { maanden: readonly KasstroomMaand[]; smal?: boolean }): EChartsCoreOption {
  const laatste = maanden.length - 1;
  const staaf = (naam: string, kleur: string, waarden: number[]) => ({
    name: naam,
    type: 'bar',
    data: waarden,
    barMaxWidth: 16,
    barGap: '15%',
    itemStyle: { color: kleur, borderRadius: [4, 4, 0, 0] },
    animationDelay: (i: number) => i * 35,
  });

  return {
    animation: !stil,
    animationDuration: 700,
    animationEasing: 'cubicOut',
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(k, { type: 'shadow', shadowStyle: { color: k.hover } }, (params) => {
      const i = punten(params)[0]?.dataIndex;
      const m = i === undefined ? undefined : maanden[i];
      if (!m) return '';
      return (
        kop(`${maandNaam(m.m)}${m.lopend ? ' (lopend)' : ''}`) +
        rij(k.in, 'Binnen', bedrag(m.in, verberg)) +
        rij(k.out, 'Uit', bedrag(m.uit, verberg)) +
        som(m.over >= 0 ? 'Over' : 'Tekort', verberg ? VERBORGEN : euro(m.over, { dec: false, plus: true }))
      );
    }),
    xAxis: {
      type: 'category',
      data: maanden.map((m) => m.m),
      ...as(k),
      axisLabel: {
        ...as(k).axisLabel,
        margin: 12,
        interval: 0,
        // Op een smal scherm alleen de beginletter; de tooltip noemt de hele maand.
        formatter: (m: string, i: number) => {
          const naam = smal ? maandKort(m).charAt(0) : maandKort(m);
          return i === laatste ? `{nu|${naam}}` : naam;
        },
        rich: { nu: { color: k.ink, fontWeight: 600, fontSize: 12, fontFamily: k.font } },
      },
    },
    yAxis: {
      type: 'value',
      min: 0,
      splitNumber: 4,
      ...as(k),
      axisLabel: verberg ? { show: false } : { ...as(k).axisLabel, formatter: (v: number) => asBedrag(v) },
      splitLine: { lineStyle: { color: k.grid } },
    },
    series: [
      staaf(
        'Binnen',
        k.in,
        maanden.map((m) => m.in),
      ),
      staaf(
        'Uit',
        k.out,
        maanden.map((m) => m.uit),
      ),
    ],
  };
}

/* ── Kasstroompagina: staven per periode, met de gekozen periode uitgelicht ── */

export function periodenOptie({
  perioden,
  gekozen,
  k,
  verberg,
  stil,
  smal = false,
}: Basis & {
  perioden: readonly KasstroomPeriode[];
  /** De sleutel van de uitgelichte periode; de andere staven worden rustiger. `null`: alles gewoon. */
  gekozen: string | null;
  smal?: boolean;
}): EChartsCoreOption {
  const staaf = (naam: string, kleur: string, waarden: number[]) => ({
    name: naam,
    type: 'bar',
    data: waarden.map((w, i) => ({
      value: w,
      itemStyle: {
        color: gekozen === null || perioden[i]?.sleutel === gekozen ? kleur : metAlpha(kleur, 0.35),
      },
    })),
    barMaxWidth: 16,
    barGap: '15%',
    itemStyle: { borderRadius: [4, 4, 0, 0] },
    cursor: 'pointer',
    animationDelay: (i: number) => i * 25,
  });
  const veel = perioden.length > 14;
  return {
    animation: !stil,
    animationDuration: 600,
    animationEasing: 'cubicOut',
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(k, { type: 'shadow', shadowStyle: { color: k.hover } }, (params) => {
      const i = punten(params)[0]?.dataIndex;
      const p = i === undefined ? undefined : perioden[i];
      if (!p) return '';
      return (
        kop(`${periodeNaam(p.sleutel)}${p.lopend ? ' (lopend)' : ''}`) +
        rij(k.in, 'Binnen', bedrag(p.in, verberg)) +
        rij(k.out, 'Uit', bedrag(p.uit, verberg)) +
        som(p.over >= 0 ? 'Over' : 'Tekort', verberg ? VERBORGEN : euro(p.over, { dec: false, plus: true }))
      );
    }),
    xAxis: {
      type: 'category',
      data: perioden.map((p) => p.sleutel),
      ...as(k),
      axisLabel: {
        ...as(k).axisLabel,
        margin: 12,
        // Bij veel staven of een smal scherm niet elk label; de tooltip en de tabel noemen alles.
        interval: veel || smal ? 'auto' : 0,
        formatter: (s: string) => periodeKort(s),
      },
    },
    yAxis: {
      type: 'value',
      min: 0,
      splitNumber: 4,
      ...as(k),
      axisLabel: verberg ? { show: false } : { ...as(k).axisLabel, formatter: (v: number) => asBedrag(v) },
      splitLine: { lineStyle: { color: k.grid } },
    },
    series: [
      staaf(
        'Binnen',
        k.in,
        perioden.map((p) => p.in),
      ),
      staaf(
        'Uit',
        k.out,
        perioden.map((p) => p.uit),
      ),
    ],
  };
}

/* ── Sankey: van inkomen naar bestemming ──────────────────────────────────── */

export function sankeyOptie({
  sankey,
  k,
  verberg,
  stil,
  smal = false,
}: Basis & { sankey: Sankey; smal?: boolean }): EChartsCoreOption {
  const kleur: Record<Sankey['knopen'][number]['soort'], string> = {
    in: k.in,
    totaal: k.ink3,
    uit: k.out,
    over: k.series,
    tekort: k.n2,
  };
  const naam = new Map(sankey.knopen.map((n) => [n.id, n.naam]));
  return {
    animation: !stil,
    animationDuration: 600,
    tooltip: {
      trigger: 'item',
      backgroundColor: k.ink,
      borderWidth: 0,
      padding: [10, 13],
      textStyle: { color: k.surface, fontFamily: k.font, fontSize: 13 },
      extraCssText: 'border-radius:12px;box-shadow:var(--sh-pop);',
      confine: true,
      // Ook een smal blok of een smalle stroom laat bij aanwijzen zijn bedrag zien.
      formatter: (p: {
        dataType?: string;
        value?: number;
        data: { van?: string; naar?: string; waarde?: number; naam?: string };
      }) =>
        p.dataType === 'edge'
          ? `${naam.get(p.data.van ?? '') ?? ''} → ${naam.get(p.data.naar ?? '') ?? ''}<br/><b>${bedrag(p.data.waarde ?? 0, verberg)}</b>`
          : `${p.data.naam ?? ''}<br/><b>${bedrag(p.value ?? 0, verberg)}</b>`,
    },
    series: [
      {
        type: 'sankey',
        left: 4,
        // Ruimte rechts voor de namen van de bestemmingen; op een telefoon smaller, met kleinere letters.
        right: smal ? 92 : 140,
        top: 8,
        bottom: 8,
        nodeWidth: 10,
        nodeGap: 10,
        nodeAlign: 'justify',
        draggable: false,
        emphasis: { focus: 'adjacency' },
        labelLayout: { hideOverlap: true },
        label: {
          color: k.ink2,
          fontFamily: k.font,
          fontSize: smal ? 11 : 12,
          width: smal ? 84 : 132,
          overflow: 'truncate',
          rich: { b: { color: k.ink3, fontFamily: k.font, fontSize: smal ? 10 : 11 } },
        },
        lineStyle: { color: 'gradient', opacity: 0.28, curveness: 0.5 },
        data: sankey.knopen.map((n) => ({
          name: n.id,
          naam: n.naam,
          itemStyle: { color: kleur[n.soort], borderWidth: 0 },
          // Naam met het bedrag eronder; overlappende labels vallen weg, de tooltip toont ze altijd.
          label: {
            formatter: (p: { value?: number }) => `${n.naam}
{b|${bedrag(p.value ?? 0, verberg)}}`,
          },
        })),
        links: sankey.stromen.map((s) => ({
          source: s.van,
          target: s.naar,
          value: s.bedrag,
          van: s.van,
          naar: s.naar,
          waarde: s.bedrag,
        })),
      },
    ],
  };
}

/* ── Rapporten: gestapeld, staaf of lijn over de vakken, en een donut ──────── */

export type RapportGrafiek = 'gestapeld' | 'staaf' | 'lijn';

/** De kleur van een reeks: betekenis waar die er is (binnen, uit, bezit), anders de vaste categorische volgorde. */
export function reeksKleur(k: Kleuren, rol: RapportReeks['rol'], index: number): string {
  switch (rol) {
    case 'in':
    case 'bezit':
      return k.in;
    case 'uit':
    case 'schuld':
      return k.out;
    case 'over':
    case 'netto':
      return k.series;
    case 'overig':
      return k.n3;
    case 'deel':
      return k.reeks[index % k.reeks.length] ?? k.n2;
  }
}

export function rapportOptie({
  rapport,
  grafiek,
  k,
  verberg,
  stil,
  smal = false,
}: Basis & { rapport: Rapport; grafiek: RapportGrafiek; smal?: boolean }): EChartsCoreOption {
  const { vakken, reeksen } = rapport;
  const lijn = grafiek === 'lijn';
  const gestapeld = grafiek === 'gestapeld' || (grafiek === 'staaf' && rapport.soort === 'vermogen');
  const kleuren = reeksen.map((r, i) => reeksKleur(k, r.rol, i));
  const heeftNegatief = reeksen.some((r) => r.waarden.some((w) => (w ?? 0) < 0));
  // Bij vermogen als staaf: bezit en schuld gestapeld rond nul, netto als lijn erdoorheen.
  const alsLijn = (r: RapportReeks) => lijn || (rapport.soort === 'vermogen' && r.rol === 'netto');
  return {
    animation: !stil,
    animationDuration: 500,
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(
      k,
      lijn ? { type: 'line', lineStyle: { color: k.axis } } : { type: 'shadow', shadowStyle: { color: k.hover } },
      (params) => {
        const i = punten(params)[0]?.dataIndex;
        const v = i === undefined ? undefined : vakken[i];
        if (i === undefined || !v) return '';
        return (
          kop(`${vakNaam(v.sleutel)}${v.lopend ? ' (lopend)' : ''}`) +
          reeksen
            .map((r, j) => {
              const w = r.waarden[i];
              return rij(
                kleuren[j] ?? k.n2,
                r.naam,
                w === null || w === undefined ? 'onbekend' : bedrag(w, verberg),
                alsLijn(r),
              );
            })
            .join('')
        );
      },
    ),
    xAxis: {
      type: 'category',
      data: vakken.map((v) => v.sleutel),
      boundaryGap: !lijn,
      ...as(k),
      axisLabel: {
        ...as(k).axisLabel,
        margin: 12,
        interval: vakken.length > (smal ? 6 : 14) ? 'auto' : 0,
        formatter: (s: string) => vakKort(s),
      },
    },
    yAxis: {
      type: 'value',
      ...(heeftNegatief ? {} : { min: 0 }),
      splitNumber: 4,
      ...as(k),
      axisLabel: verberg ? { show: false } : { ...as(k).axisLabel, formatter: (w: number) => asBedrag(w) },
      splitLine: { lineStyle: { color: k.grid } },
    },
    series: reeksen.map((r, j) =>
      alsLijn(r)
        ? {
            name: r.naam,
            type: 'line',
            data: r.waarden,
            connectNulls: false,
            showSymbol: vakken.length <= 24,
            symbolSize: 6,
            lineStyle: { width: 2, color: kleuren[j] },
            itemStyle: { color: kleuren[j] },
            z: 3,
          }
        : {
            name: r.naam,
            type: 'bar',
            data: r.waarden,
            ...(gestapeld ? { stack: 'totaal' } : {}),
            barMaxWidth: gestapeld ? 28 : 16,
            barGap: '15%',
            itemStyle: {
              color: kleuren[j],
              borderRadius: gestapeld ? 0 : [4, 4, 0, 0],
              // Een dunne rand in de kaartkleur scheidt de gestapelde delen.
              ...(gestapeld ? { borderColor: k.surface, borderWidth: 1 } : {}),
            },
          },
    ),
  };
}

export function donutOptie({ rijen, k, verberg, stil }: Basis & { rijen: Rapport['rijen'] }): EChartsCoreOption {
  const eigen = rijen.filter((r) => r.bedrag > 0).slice(0, 7);
  const rest = rijen.filter((r) => r.bedrag > 0).slice(7);
  const data = [
    ...eigen.map((r, i) => ({ name: r.naam, value: r.bedrag, itemStyle: { color: k.reeks[i] ?? k.n2 } })),
    ...(rest.length > 0
      ? [{ name: 'Overige', value: rest.reduce((s, r) => s + r.bedrag, 0), itemStyle: { color: k.n3 } }]
      : []),
  ];
  return {
    animation: !stil,
    animationDuration: 500,
    tooltip: {
      trigger: 'item',
      backgroundColor: k.ink,
      borderWidth: 0,
      padding: [10, 13],
      textStyle: { color: k.surface, fontFamily: k.font, fontSize: 13 },
      extraCssText: 'border-radius:12px;box-shadow:var(--sh-pop);',
      confine: true,
      formatter: (p: { name: string; value: number; percent: number }) =>
        `${p.name}<br/><b>${bedrag(p.value, verberg)}</b> · ${Math.round(p.percent)}%`,
    },
    series: [
      {
        type: 'pie',
        radius: ['58%', '82%'],
        padAngle: 1,
        itemStyle: { borderColor: k.surface, borderWidth: 2, borderRadius: 4 },
        label: { show: false },
        emphasis: { scale: true, scaleSize: 4 },
        data,
      },
    ],
  };
}
