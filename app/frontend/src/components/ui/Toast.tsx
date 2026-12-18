import { useSyncExternalStore } from 'react';

interface Melding {
  id: number;
  tekst: string;
  actie?: { label: string; onClick: () => void };
}

/** Hoe lang een melding blijft staan. Met een actie langer: je moet de tijd hebben om te lezen en te klikken. */
export const DUUR_MS = { gewoon: 4000, metActie: 20000 } as const;

let lijst: Melding[] = [];
let teller = 0;
const luisteraars = new Set<() => void>();
/** Per melding: hoeveel tijd er nog over is en de lopende klok (die pauzeert zolang je erbij bent). */
const klokken = new Map<number, { rest: number; start: number; timer: ReturnType<typeof setTimeout> | null }>();
const meld = () => {
  for (const l of luisteraars) l();
};
const abonneer = (l: () => void) => {
  luisteraars.add(l);
  return () => luisteraars.delete(l);
};

function sluit(id: number) {
  const klok = klokken.get(id);
  if (klok?.timer) clearTimeout(klok.timer);
  klokken.delete(id);
  lijst = lijst.filter((m) => m.id !== id);
  meld();
}

function start(id: number) {
  const klok = klokken.get(id);
  if (!klok || klok.timer) return;
  klok.start = Date.now();
  klok.timer = setTimeout(() => sluit(id), klok.rest);
}

function pauzeer(id: number) {
  const klok = klokken.get(id);
  if (!klok?.timer) return;
  clearTimeout(klok.timer);
  klok.timer = null;
  klok.rest = Math.max(0, klok.rest - (Date.now() - klok.start));
}

/** Wanneer een melding voor het laatst werd aangeraakt (muis, pen of vinger). */
let aangeraakt = 0;

/**
 * Of de gebruiker net een melding aanraakte. Een open paneel sluit bij een klik
 * ernaast; een klik op "Ongedaan maken" hoort daar niet bij.
 */
export function meldingNetAangeraakt(): boolean {
  return Date.now() - aangeraakt < 1000;
}

/** Alle meldingen weg, met hun klokken. Voor tests: elke test begint met een leeg scherm. */
export function wisAlleMeldingen(): void {
  for (const id of [...klokken.keys()]) sluit(id);
  lijst = [];
  meld();
}

/**
 * Korte bevestiging onderaan. Met `actie` kan de gebruiker een wijziging
 * ongedaan maken zolang de melding zichtbaar is: die blijft langer staan en
 * pauzeert zolang de muis erop staat of de knop focus heeft. Wie haar toch
 * mist, draait terug via "Recente wijzigingen" in de kop.
 */
export function toon(tekst: string, opties: { actie?: Melding['actie']; duurMs?: number } = {}): void {
  const id = ++teller;
  lijst = [...lijst, { id, tekst, ...(opties.actie ? { actie: opties.actie } : {}) }];
  klokken.set(id, {
    rest: opties.duurMs ?? (opties.actie ? DUUR_MS.metActie : DUUR_MS.gewoon),
    start: 0,
    timer: null,
  });
  start(id);
  meld();
}

/** Eén keer in de AppShell. Meldingen worden voorgelezen zonder de gebruiker te storen. */
export function Toaster() {
  const meldingen = useSyncExternalStore(
    abonneer,
    () => lijst,
    () => lijst,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      data-melding
      className="pointer-events-none fixed bottom-7 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2 telefoon:bottom-[88px]"
    >
      {meldingen.map((m) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: de handlers pauzeren alleen de klok; de knop erin is het bedieningselement.
        <div
          key={m.id}
          onPointerDown={() => {
            aangeraakt = Date.now();
          }}
          onMouseEnter={() => pauzeer(m.id)}
          onMouseLeave={() => start(m.id)}
          onFocus={() => pauzeer(m.id)}
          onBlur={() => start(m.id)}
          className="pointer-events-auto flex max-w-[min(560px,92vw)] animate-[toast-in_0.2s_var(--ease-uit)] items-center gap-4 rounded-control bg-ink px-[18px] py-[11px] text-[13.5px] font-[520] text-surface shadow-pop"
        >
          <span>{m.tekst}</span>
          {m.actie ? (
            <button
              type="button"
              className="rounded-md px-1 font-semibold underline underline-offset-2"
              onClick={() => {
                m.actie?.onClick();
                sluit(m.id);
              }}
            >
              {m.actie.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
