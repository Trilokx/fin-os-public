import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { IconButton } from './Buttons';
import { meldingNetAangeraakt } from './Toast';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titel: ReactNode;
  children: ReactNode;
}

/**
 * Een paneel met details naast de lijst: rechts op een breed scherm, van onder
 * op een telefoon. De focus blijft erin, Esc sluit, en na het sluiten keert
 * de focus terug naar waar je vandaan kwam.
 */
export function Sheet({ open, onOpenChange, titel, children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[84] animate-[veil-in_0.2s_ease-out] bg-[var(--veil)]" />
        <Dialog.Content
          // Een melding onderaan ("Ongedaan maken") hoort bij wat je hier deed: erop klikken sluit het paneel
          // niet. Radix beslist soms pas na de klik, als de melding al weg is; daarom onthoudt de melding de aanraking.
          onInteractOutside={(e) => {
            const binnenMelding = e.target instanceof Element && e.target.closest('[data-melding]') !== null;
            if (binnenMelding || meldingNetAangeraakt()) e.preventDefault();
          }}
          aria-describedby={undefined}
          className={
            'fixed inset-y-0 right-0 z-[85] flex w-[min(460px,100vw)] animate-[paneel-in_0.24s_var(--ease-uit)] flex-col overflow-y-auto bg-surface shadow-pop outline-none ' +
            'telefoon:inset-x-0 telefoon:top-auto telefoon:bottom-0 telefoon:h-auto telefoon:max-h-[90vh] telefoon:w-auto telefoon:animate-[pop-in_0.2s_var(--ease-uit)] telefoon:rounded-t-[20px]'
          }
        >
          <div className="flex items-start justify-between gap-3 px-6 pt-5 telefoon:px-5">
            <Dialog.Title className="m-0 text-[13px] font-medium text-ink-3">{titel}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton icoon="x" label="Sluiten" maat="sm" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
