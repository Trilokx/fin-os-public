import { cx } from '../../lib/cx';

interface Props {
  waarden: readonly number[];
  className?: string;
}

const B = 88;
const H = 28;
const RAND = 3;

/**
 * Een klein lijntje van een verloop, zonder assen: alleen de vorm. Het bedrag
 * staat er altijd naast, dus het lijntje is versiering voor schermlezers.
 */
export function Sparkline({ waarden, className }: Props) {
  if (waarden.length < 2) return null;
  const min = Math.min(...waarden);
  const max = Math.max(...waarden);
  const bereik = max - min;
  const x = (i: number) => RAND + (i * (B - 2 * RAND)) / (waarden.length - 1);
  // Een vlak verloop staat midden in het vak in plaats van onderaan.
  const y = (v: number) => (bereik === 0 ? H / 2 : H - RAND - ((v - min) * (H - 2 * RAND)) / bereik);
  const punten = waarden.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const laatste = waarden.length - 1;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${B} ${H}`}
      className={cx('h-7 w-[88px] flex-none overflow-visible text-ink-3', className)}
    >
      <polyline
        points={punten.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={x(laatste)} cy={y(waarden[laatste] ?? 0)} r="2.2" fill="currentColor" />
    </svg>
  );
}
