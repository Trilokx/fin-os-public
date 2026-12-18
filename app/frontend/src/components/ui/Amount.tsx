import { cx } from '../../lib/cx';
import { bedragTekst, type EuroOpties, euro, groteDelen } from '../../lib/format';
import { Icon } from '../icons/Icon';

export type Toon = 'geen' | 'auto' | 'positief' | 'negatief' | 'gedempt';

const TOON_KLASSE: Record<Exclude<Toon, 'auto'>, string> = {
  geen: '',
  positief: 'text-in-ink',
  negatief: 'text-out-ink',
  gedempt: 'text-ink-3',
};

interface AmountProps {
  centen: number;
  opties?: EuroOpties;
  /** `auto`: positieve bedragen groen, de rest in de gewone tekstkleur. */
  toon?: Toon;
  className?: string;
}

/**
 * Een bedrag met teken, in gelijke cijferbreedte. Wordt onscherp bij "bedragen
 * verbergen". De kleur draagt nooit alleen de betekenis: het teken staat er altijd.
 */
export function Amount({ centen, opties, toon = 'geen', className }: AmountProps) {
  const gekozen = toon === 'auto' ? (centen > 0 ? 'positief' : 'geen') : toon;
  return <span className={cx('num', TOON_KLASSE[gekozen], className)}>{euro(centen, opties)}</span>;
}

interface KeyFigureProps {
  centen: number;
  className?: string;
}

/** Het grote getal van een kaart: euro's groot, centen klein en gedempt. */
export function KeyFigure({ centen, className }: KeyFigureProps) {
  const { negatief, euros, cent } = groteDelen(centen);
  return (
    <>
      <span
        aria-hidden="true"
        className={cx(
          'num block text-hero leading-none font-semibold tracking-[-0.04em] telefoon:text-[44px]',
          className,
        )}
      >
        {negatief ? '−' : ''}
        <span className="mr-[0.08em] align-[0.42em] text-[0.5em] font-medium tracking-normal text-ink-2">€</span>
        {euros}
        <span className="text-[0.5em] font-medium tracking-[-0.01em] text-ink-3">,{cent}</span>
      </span>
      <span className="sr-only">{bedragTekst(centen)}</span>
    </>
  );
}

interface DeltaProps {
  /** Verschil in centen; bepaalt richting en kleur. */
  centen: number;
  children: React.ReactNode;
}

/** Verandering ten opzichte van eerder: pijl, kleur én tekst, nooit alleen kleur. */
export function Delta({ centen, children }: DeltaProps) {
  const richting = centen > 0 ? 'omhoog' : centen < 0 ? 'omlaag' : 'gelijk';
  return (
    <span
      className={cx(
        'num inline-flex h-[26px] items-center gap-1.5 rounded-full pr-2.5 pl-2 text-small font-semibold',
        richting === 'omhoog' && 'bg-in-wash text-in-ink',
        richting === 'omlaag' && 'bg-out-wash text-out-ink',
        richting === 'gelijk' && 'bg-hover text-ink-2',
      )}
    >
      {richting !== 'gelijk' ? <Icon naam={richting === 'omhoog' ? 'up' : 'down2'} maat={14} /> : null}
      {children}
    </span>
  );
}
