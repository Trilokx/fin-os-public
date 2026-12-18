/**
 * De enige plek waar ECharts wordt geladen (en daarmee zijn gewicht). Alleen
 * wat we gebruiken zit in de bundel: lijnen, staven, sankey, donut, raster, tooltip, markeringen.
 */
import { BarChart, LineChart, PieChart, SankeyChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';

echarts.use([
  LineChart,
  BarChart,
  SankeyChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkPointComponent,
  AriaComponent,
  SVGRenderer,
]);

interface Props {
  optie: echarts.EChartsCoreOption;
  /** Korte samenvatting voor schermlezers; de gegevens staan ook in de tabelweergave. */
  label: string;
  /**
   * Klik op een kolom van een grafiek met een categorie-as: de index van die
   * kolom. Alleen met de muis; met het toetsenbord kies je via de tabelweergave.
   */
  onKlik?: (index: number) => void;
}

/** Vult de omhullende `relative`-houder helemaal; die bepaalt de afmetingen. */
export default function EChartCanvas({ optie, label, onKlik }: Props) {
  const houder = useRef<HTMLDivElement>(null);
  const grafiek = useRef<echarts.ECharts | null>(null);
  const klik = useRef(onKlik);
  klik.current = onKlik;

  useEffect(() => {
    const el = houder.current;
    if (!el) return;
    const c = echarts.init(el, undefined, { renderer: 'svg' });
    grafiek.current = c;
    // Overal in de kolom klikken telt, niet alleen precies op een dunne staaf.
    c.getZr().on('click', (e: { offsetX: number; offsetY: number }) => {
      if (!klik.current || !c.containPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY])) return;
      const [index] = c.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]) as number[];
      if (index !== undefined && Number.isFinite(index)) klik.current(Math.round(index));
    });
    const waarnemer = new ResizeObserver(() => c.resize());
    waarnemer.observe(el);
    return () => {
      waarnemer.disconnect();
      c.dispose();
      grafiek.current = null;
    };
  }, []);

  useEffect(() => {
    grafiek.current?.setOption(optie, { notMerge: true });
  }, [optie]);

  return <div ref={houder} role="img" aria-label={label} className="absolute inset-0" />;
}
