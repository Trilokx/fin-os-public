import { cx } from '../../lib/cx';

interface Item {
  label: string;
  kleur: string;
  /** Een lijn in plaats van een vlak, voor lijngrafieken. */
  lijn?: boolean;
}

/** Bij twee of meer reeksen staat er altijd een legenda: kleur alleen is nooit genoeg. */
export function Legenda({ items, className }: { items: readonly Item[]; className?: string }) {
  return (
    <ul className={cx('m-0 mb-2 flex list-none flex-wrap gap-[18px] p-0 text-small text-ink-2', className)}>
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center">
          <i
            aria-hidden="true"
            className={cx('mr-[7px] inline-block', i.lijn ? 'h-[3px] w-3.5 rounded-sm' : 'size-2.5 rounded-[3px]')}
            style={{ background: i.kleur }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
