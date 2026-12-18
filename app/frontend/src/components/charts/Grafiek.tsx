import type { EChartsCoreOption } from 'echarts/core';
import { lazy, Suspense } from 'react';
import { cx } from '../../lib/cx';
import { Skelet } from '../ui/Toestanden';

// ECharts is het zwaarste onderdeel van de app; het laadt pas als een grafiek getoond wordt.
const Canvas = lazy(() => import('./EChartCanvas'));

interface Props {
  optie: EChartsCoreOption;
  /** Minimale hoogte in pixels; met `flex-1` groeit de grafiek mee met de kaart. */
  hoogte: number;
  label: string;
  className?: string;
  /** Klik op een kolom (alleen bij een categorie-as); zie `EChartCanvas`. */
  onKlik?: (index: number) => void;
}

/** Een grafiek met een grijs blok terwijl ze laadt, zodat er niets verspringt. */
export function Grafiek({ optie, hoogte, label, className, onKlik }: Props) {
  return (
    <div className={cx('relative', className)} style={{ minHeight: hoogte }}>
      <Suspense fallback={<Skelet className="absolute inset-0" />}>
        <Canvas optie={optie} label={label} {...(onKlik ? { onKlik } : {})} />
      </Suspense>
    </div>
  );
}
