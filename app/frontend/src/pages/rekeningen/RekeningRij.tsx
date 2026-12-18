import type { Rekening, RekeningGroepSleutel } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { Icon } from '../../components/icons/Icon';
import type { IcoonNaam } from '../../components/icons/iconen';
import { Amount } from '../../components/ui/Amount';
import { Sparkline } from '../../components/ui/Sparkline';
import { euro, korteDatum, meervoud } from '../../lib/format';
import { BankBadge } from './BankBadge';

export const GROEP_ICOON: Record<RekeningGroepSleutel, IcoonNaam> = {
  betalen: 'bank',
  sparen: 'sprout',
  beleggen: 'chart',
  schulden: 'card',
  overig: 'wallet',
};

interface Props {
  r: Rekening;
  sync: string | null;
  vandaag: string;
}

/** Eén rekening in de lijst: naam, of het klopt met de bank, een lijntje, en het saldo. */
export function RekeningRij({ r, sync, vandaag }: Props) {
  const sub = [
    r.buitenBudget ? 'Buiten budget' : null,
    r.afgeleid
      ? `Stand ${korteDatum(r.afgeleid.sinds)} min ${meervoud(r.afgeleid.aantal, 'aflossing', 'aflossingen')} (${euro(r.afgeleid.bedrag, { dec: false })}) · geschat`
      : r.laatsteBoeking
        ? `Laatste boeking ${korteDatum(r.laatsteBoeking)}`
        : 'Nog geen boekingen',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to="/rekeningen/$id"
      params={{ id: r.id }}
      className="group grid grid-cols-[36px_minmax(0,1fr)_auto_88px_132px] items-center gap-x-4 rounded-[14px] px-2 py-3 transition-colors hover:bg-hover telefoon:grid-cols-[36px_minmax(0,1fr)_auto] telefoon:gap-x-3"
    >
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-hover text-ink-2">
        <Icon naam={GROEP_ICOON[r.groep]} maat={18} />
      </span>
      <div className="min-w-0">
        <p className="m-0 truncate text-[14.5px] font-[560]">{r.naam}</p>
        <p className="m-0 truncate text-small text-ink-3 telefoon:whitespace-normal">{sub}</p>
      </div>
      <div className="telefoon:col-start-2 telefoon:row-start-2 telefoon:mt-1">
        {r.bank ? <BankBadge bank={r.bank} sync={sync} vandaag={vandaag} alleenAfwijking /> : null}
      </div>
      <div className="telefoon:hidden">{r.lijn ? <Sparkline waarden={r.lijn} /> : null}</div>
      <div className="text-right telefoon:col-start-3 telefoon:row-start-1">
        <Amount centen={r.saldo} className="text-[15px] font-semibold" toon={r.saldo < 0 ? 'negatief' : 'geen'} />
      </div>
    </Link>
  );
}
