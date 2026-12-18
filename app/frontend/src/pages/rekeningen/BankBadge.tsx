import type { BankStatus } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import { Tooltip } from '../../components/ui/Overlays';
import { cx } from '../../lib/cx';
import { euro, tijdstipTekst } from '../../lib/format';

interface Props {
  bank: BankStatus;
  /** Tijdstip van de laatste bank-sync, voor in de uitleg. */
  sync: string | null;
  vandaag: string;
  /** In een lijst: alleen iets tonen als het afwijkt; kloppen is daar de norm. */
  alleenAfwijking?: boolean;
  className?: string;
}

const meerOfMinder = (verschil: number) => (verschil > 0 ? 'meer' : 'minder');

/** Zegt of het saldo klopt met wat de bank meldde; kleur en icoon gaan altijd samen met tekst. */
export function BankBadge({ bank, sync, vandaag, alleenAfwijking = false, className }: Props) {
  const wanneer = sync ? ` bij de sync van ${tijdstipTekst(sync, vandaag)}` : ' bij de laatste sync';
  if (bank.status === 'klopt') {
    if (alleenAfwijking) return null;
    return (
      <Tooltip label={`De bank meldt ${euro(bank.bank)}${wanneer}: precies wat de administratie optelt.`} zijde="top">
        <span className={cx('inline-flex items-center gap-1 text-micro font-[560] text-in-ink', className)}>
          <Icon naam="check" maat={14} />
          Klopt met de bank
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip
      label={`De bank meldt ${euro(bank.bank)}${wanneer}, ${euro(Math.abs(bank.verschil))} ${meerOfMinder(bank.verschil)} dan de administratie.`}
      zijde="top"
    >
      <span
        className={cx(
          'inline-flex h-[22px] items-center gap-1 rounded-full bg-out-wash px-2 text-micro font-[560] text-out-ink',
          className,
        )}
      >
        <Icon naam="alert" maat={13} />
        Wijkt af van de bank
      </span>
    </Tooltip>
  );
}
