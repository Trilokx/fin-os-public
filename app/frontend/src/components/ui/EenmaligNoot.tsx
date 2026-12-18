import { meervoud } from '../../lib/format';
import { LinkKnop } from './Buttons';

/**
 * Zegt eerlijk dat een gemiddelde zonder eenmalige transacties is berekend,
 * met een link naar welke dat zijn. Zonder eenmalige transacties: niets.
 */
export function EenmaligNoot({ aantal, className }: { aantal: number; className?: string }) {
  if (aantal <= 0) return null;
  return (
    <p className={`m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-3 ${className ?? ''}`}>
      <span>
        {meervoud(aantal, 'eenmalige transactie telt', 'eenmalige transacties tellen')} niet mee in het gemiddelde.
      </span>
      <LinkKnop to="/transacties" search={{ eenmalig: true }}>
        Bekijk
      </LinkKnop>
    </p>
  );
}
