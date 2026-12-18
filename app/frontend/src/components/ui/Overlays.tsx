import { Popover as RadixPopover, Tooltip as RadixTooltip } from 'radix-ui';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cx } from '../../lib/cx';

/** Eén keer om de hele app: korte vertraging, en daarna snel achter elkaar. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={500} skipDelayDuration={250}>
      {children}
    </RadixTooltip.Provider>
  );
}

/** Uitleg bij een knop met alleen een icoon; verschijnt bij muis én toetsenbordfocus. */
export function Tooltip({
  label,
  children,
  zijde = 'bottom',
}: {
  label: string;
  children: ReactElement;
  zijde?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={zijde}
          sideOffset={8}
          className="z-[96] rounded-xl bg-ink px-3 py-2 text-small font-medium text-surface shadow-pop data-[state=delayed-open]:animate-[pop-in_0.12s_ease-out]"
        >
          {label}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;

export function PopoverInhoud({ className, children, ...rest }: ComponentProps<typeof RadixPopover.Content>) {
  return (
    <RadixPopover.Portal>
      <RadixPopover.Content
        sideOffset={8}
        collisionPadding={12}
        className={cx(
          'z-[95] w-[min(380px,calc(100vw-24px))] rounded-2xl bg-surface p-1.5 shadow-pop',
          'data-[state=open]:animate-[pop-in_0.16s_var(--ease-uit)]',
          className,
        )}
        {...rest}
      >
        {children}
      </RadixPopover.Content>
    </RadixPopover.Portal>
  );
}
