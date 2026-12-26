import { cx } from '../../lib/cx';

/**
 * Het beeldmerk: een F van drie balken en een oranje punt. Kleurt mee met het
 * thema (inkt en oppervlak); alleen de punt is altijd oranje.
 */
export function Logomerk({ maat = 32, className }: { maat?: number; className?: string }) {
  return (
    <svg width={maat} height={maat} viewBox="0 0 32 32" aria-hidden="true" className={cx('block flex-none', className)}>
      <rect width="32" height="32" rx="9" fill="var(--ink)" />
      <rect x="9" y="8" width="4" height="16" rx="2" fill="var(--surface)" />
      <rect x="9" y="8" width="14" height="4" rx="2" fill="var(--surface)" />
      <rect x="9" y="14" width="10" height="4" rx="2" fill="var(--surface)" />
      <circle cx="22" cy="22" r="2.6" fill="#eb6834" />
    </svg>
  );
}

/** Beeldmerk met woordmerk. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-[11px]', className)}>
      <Logomerk />
      <span className="text-[16.5px] font-[650] tracking-[-0.02em]">Fin OS</span>
    </span>
  );
}
