import { useSyncExternalStore } from 'react';

/** Of de zoek- en commandobalk (Ctrl K) open is; te openen vanaf elke knop. */
let open = false;
const luisteraars = new Set<() => void>();
const zet = (waarde: boolean) => {
  if (open === waarde) return;
  open = waarde;
  for (const l of luisteraars) l();
};

export const palette = {
  open: () => zet(true),
  sluit: () => zet(false),
  wissel: () => zet(!open),
};

export function usePaletteOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      luisteraars.add(l);
      return () => luisteraars.delete(l);
    },
    () => open,
    () => false,
  );
}

/** "Ctrl K" op Windows en Linux, "⌘K" op een Mac. */
export function sneltoetsLabel(): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? '⌘K' : 'Ctrl K';
}
