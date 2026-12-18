import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../../lib/cx';

/** Een kaart: de basis-eenheid van elk scherm. Geef `aria-labelledby` mee met het id van de titel. */
export function Card({ className, ...rest }: ComponentProps<'section'>) {
  return (
    <section
      className={cx(
        'relative min-w-0 rounded-card border border-line bg-surface p-[22px_24px_24px] shadow-1',
        'transition-[box-shadow,border-color] duration-200 hover:shadow-2 telefoon:p-5',
        className,
      )}
      {...rest}
    />
  );
}

interface KopProps {
  /** Het id van de titel, voor `aria-labelledby` op de kaart. */
  id: string;
  titel: ReactNode;
  /** `label`: klein en rustig, voor kaarten waar een groot getal de hoofdzaak is. */
  stijl?: 'titel' | 'label';
  sub?: ReactNode;
  acties?: ReactNode;
}

export function CardHeader({ id, titel, stijl = 'titel', sub, acties }: KopProps) {
  return (
    <div className="mb-[18px] flex flex-wrap items-start justify-between gap-x-3.5 gap-y-2">
      <div>
        <h2
          id={id}
          className={
            stijl === 'label'
              ? 'm-0 text-small font-medium text-ink-2'
              : 'm-0 text-h2 font-semibold tracking-[-0.012em]'
          }
        >
          {titel}
        </h2>
        {sub ? <p className="mt-[3px] text-small text-ink-3">{sub}</p> : null}
      </div>
      {acties ? <div className="flex flex-wrap items-center gap-2">{acties}</div> : null}
    </div>
  );
}

/** Regel onderaan een kaart, met een dunne lijn erboven. */
export function CardFoot({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line pt-3.5 text-small text-ink-2">
      {children}
    </div>
  );
}
