import { ToggleGroup } from 'radix-ui';
import type { ReactNode } from 'react';

interface Optie<T extends string> {
  waarde: T;
  label: ReactNode;
  /** Voor schermlezers als het zichtbare label te kort is ("1M" is "1 maand"). */
  aria?: string;
}

interface Props<T extends string> {
  waarde: T;
  onChange: (waarde: T) => void;
  opties: ReadonlyArray<Optie<T>>;
  /** Waar de keuze over gaat, voor schermlezers. */
  label: string;
}

/**
 * Een keuze uit een paar opties naast elkaar (periode, weergave). Pijltjestoetsen
 * wisselen, Tab gaat door naar het volgende element; er is altijd één optie gekozen.
 */
export function Segmented<T extends string>({ waarde, onChange, opties, label }: Props<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={waarde}
      onValueChange={(nieuw) => {
        if (nieuw) onChange(nieuw as T);
      }}
      aria-label={label}
      className="inline-flex gap-0.5 rounded-[10px] bg-hover p-[3px]"
    >
      {opties.map((o) => (
        <ToggleGroup.Item
          key={o.waarde}
          value={o.waarde}
          aria-label={o.aria}
          className="h-[26px] rounded-lg px-[11px] text-small font-[550] text-ink-2 transition-colors hover:text-ink data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:shadow-[0_0_0_1px_var(--line),var(--sh-1)]"
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
