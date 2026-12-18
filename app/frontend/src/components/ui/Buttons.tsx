import { Link, type LinkProps } from '@tanstack/react-router';
import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { Icon } from '../icons/Icon';
import type { IcoonNaam } from '../icons/iconen';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icoon: IcoonNaam;
  /** Verplicht: een knop met alleen een icoon heeft een naam nodig voor schermlezers. */
  label: string;
  maat?: 'md' | 'sm';
  /** Kleine oranje stip: er is iets dat aandacht vraagt. */
  pip?: boolean;
}

export function IconButton({ icoon, label, maat = 'md', pip = false, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cx(
        'relative grid place-items-center border border-line bg-surface text-ink-2 shadow-1',
        'transition-colors hover:border-line-strong hover:text-ink',
        maat === 'md' ? 'size-10 rounded-control' : 'size-8 rounded-[10px]',
        className,
      )}
      {...rest}
    >
      <Icon naam={icoon} maat={maat === 'md' ? 18 : 16} />
      {pip ? (
        <span
          aria-hidden="true"
          className="absolute top-[9px] right-2.5 size-[7px] rounded-full bg-out ring-2 ring-surface"
        />
      ) : null}
    </button>
  );
}

interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'standaard' | 'primair';
  icoon?: IcoonNaam;
}

export function Button({ variant = 'standaard', icoon, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex h-10 items-center gap-2 rounded-control border px-[18px] text-[13.5px] font-[580] transition-[background-color,opacity]',
        variant === 'primair'
          ? 'border-ink bg-ink text-surface hover:opacity-90'
          : 'border-line-strong bg-surface hover:bg-hover',
        'disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      {icoon ? <Icon naam={icoon} maat={16} /> : null}
      {children}
    </button>
  );
}

export const LINKKNOP =
  'group inline-flex items-center gap-1 border-0 bg-transparent p-0 text-small font-[550] text-ink-2 hover:text-ink';

/** Tekstlink met pijl, voor "Alle transacties ›". */
export function LinkKnop({ children, ...rest }: LinkProps & { children: ReactNode }) {
  return (
    <Link className={LINKKNOP} {...rest}>
      {children}
      <Icon naam="right" maat={14} className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/** Tekstknop met pijl voor acties in plaats van navigatie. */
export function TekstKnop({ children, className, ...rest }: ComponentProps<'button'>) {
  return (
    <button type="button" className={cx(LINKKNOP, className)} {...rest}>
      {children}
    </button>
  );
}

interface PillProps {
  toon?: 'neutraal' | 'let-op';
  children: ReactNode;
}

export function Pill({ toon = 'neutraal', children }: PillProps) {
  return (
    <span
      className={cx(
        'inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-full px-[9px] text-micro font-[520] whitespace-nowrap',
        toon === 'let-op' ? 'bg-warn-wash text-warn-ink' : 'bg-hover text-ink-2',
      )}
    >
      {children}
    </span>
  );
}
