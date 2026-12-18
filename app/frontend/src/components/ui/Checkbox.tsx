import { Checkbox as RadixCheckbox } from 'radix-ui';
import type { MouseEvent } from 'react';
import { cx } from '../../lib/cx';
import { Icon } from '../icons/Icon';

interface Props {
  checked: boolean;
  onCheckedChange: (aan: boolean) => void;
  /** Verplicht: een selectievakje heeft een naam nodig voor schermlezers. */
  label: string;
  id?: string;
  /** Voor een klik met shift (een bereik kiezen): `preventDefault` laat het vakje zelf niets doen. */
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

export function Checkbox({ checked, onCheckedChange, label, id, onClick, className }: Props) {
  return (
    <RadixCheckbox.Root
      checked={checked}
      onCheckedChange={(waarde) => onCheckedChange(waarde === true)}
      {...(onClick ? { onClick } : {})}
      {...(id ? { id } : {})}
      aria-label={label}
      className={cx(
        'grid size-[18px] flex-none place-items-center rounded-[6px] border border-line-strong bg-surface text-surface transition-colors',
        'hover:border-ink-3 data-[state=checked]:border-ink data-[state=checked]:bg-ink',
        className,
      )}
    >
      <RadixCheckbox.Indicator>
        <Icon naam="check" maat={13} />
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
}
