import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { Icon } from '../icons/Icon';
import { Popover, PopoverInhoud, PopoverTrigger } from './Overlays';

interface Props {
  /** Wat het filter is: "Periode", "Rekening". */
  label: string;
  /** Wat er gekozen is, kort: "Deze maand", "3 rekeningen"; leeg als het filter uit staat. */
  waarde?: string | undefined;
  /** Zet het filter uit; alleen zichtbaar als er iets gekozen is. */
  onWis?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Een filter als chip met een paneel. Staat het filter aan, dan toont de chip
 * de keuze en heeft hij een eigen knop om te wissen; kleur draagt daarbij nooit
 * alleen de betekenis, want de keuze staat er in tekst.
 */
export function FilterChip({ label, waarde, onWis, children, className }: Props) {
  const aan = Boolean(waarde);
  return (
    <Popover>
      <div
        className={cx(
          'inline-flex h-9 items-center rounded-full border text-[13px] font-[540] transition-colors',
          aan ? 'border-ink bg-surface text-ink' : 'border-line-strong bg-surface text-ink-2 hover:border-ink-3',
          className,
        )}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cx('inline-flex h-full items-center gap-1.5 rounded-full pl-3.5', aan ? 'pr-1.5' : 'pr-3')}
          >
            <span className="max-w-[240px] truncate">
              {label}
              {aan ? ': ' : ''}
              {aan ? <span className="font-semibold">{waarde}</span> : null}
            </span>
            {aan ? null : <Icon naam="down" maat={14} className="text-ink-3" />}
          </button>
        </PopoverTrigger>
        {aan && onWis ? (
          <button
            type="button"
            aria-label={`Wis filter ${label}`}
            onClick={onWis}
            className="mr-1.5 grid size-6 place-items-center rounded-full text-ink-3 hover:bg-hover hover:text-ink"
          >
            <Icon naam="x" maat={13} />
          </button>
        ) : null}
      </div>
      <PopoverInhoud className="w-[min(320px,calc(100vw-24px))] p-2">{children}</PopoverInhoud>
    </Popover>
  );
}
