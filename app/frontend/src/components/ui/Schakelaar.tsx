import { Switch } from 'radix-ui';
import { cx } from '../../lib/cx';

interface Props {
  id: string;
  aan: boolean;
  onChange: (aan: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Aan of uit, voor een instelling die meteen geldt. Koppel een `<label htmlFor>` voor de naam. */
export function Schakelaar({ id, aan, onChange, disabled = false, className }: Props) {
  return (
    <Switch.Root
      id={id}
      checked={aan}
      onCheckedChange={onChange}
      disabled={disabled}
      className={cx(
        'relative inline-flex h-6 w-10 flex-none items-center rounded-full border border-line-strong bg-hover transition-colors',
        'data-[state=checked]:border-ink data-[state=checked]:bg-ink disabled:opacity-60',
        className,
      )}
    >
      <Switch.Thumb className="block size-[18px] translate-x-[2px] rounded-full bg-surface shadow-1 transition-transform data-[state=checked]:translate-x-[18px]" />
    </Switch.Root>
  );
}
