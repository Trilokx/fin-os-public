import { createElement } from 'react';
import { cx } from '../../lib/cx';
import { ICONEN, type IcoonNaam } from './iconen';

interface Props {
  naam: IcoonNaam;
  maat?: number;
  className?: string;
}

/** Decoratief icoon: schermlezers slaan het over, de knop of tekst ernaast draagt de betekenis. */
export function Icon({ naam, maat = 18, className }: Props) {
  return (
    <svg
      width={maat}
      height={maat}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cx('block flex-none', className)}
    >
      {ICONEN[naam].map((vorm, i) => createElement(vorm.tag, { key: `${naam}-${i}`, ...vorm.attrs }))}
    </svg>
  );
}
