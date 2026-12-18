import type { Transactie } from '@finos/shared';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { Skelet } from '../../components/ui/Toestanden';
import { dagKop } from '../../lib/format';
import { TransactieRegel } from './TransactieRegel';

type Item = { soort: 'dag'; datum: string } | { soort: 'rij'; t: Transactie };

const HOOGTE_DAG = 40;
const HOOGTE_RIJ = 68;
/** Zoveel rijen voor het einde begint het laden van de volgende pagina al. */
const VOORUIT_LADEN = 25;

/** De rijen gegroepeerd per dag, de nieuwste bovenaan zoals de server ze stuurt. */
export function metDagen(rijen: readonly Transactie[]): Item[] {
  const items: Item[] = [];
  let vorige = '';
  for (const t of rijen) {
    if (t.datum !== vorige) {
      items.push({ soort: 'dag', datum: t.datum });
      vorige = t.datum;
    }
    items.push({ soort: 'rij', t });
  }
  return items;
}

interface Props {
  rijen: readonly Transactie[];
  vandaag: string;
  heeftVolgende: boolean;
  bezigMetVolgende: boolean;
  laadVolgende: () => void;
  onOpen: (t: Transactie) => void;
  /** Selectie; zonder deze functie zijn er geen selectievakjes. */
  selectie?: ReadonlySet<string>;
  onSelecteer?: (t: Transactie, aan: boolean, bereik: boolean) => void;
  renderCategorie?: (t: Transactie) => ReactNode;
  metRekening?: boolean;
}

const isTekstveld = (el: Element | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * De lijst met transacties. Alleen wat in beeld is wordt getekend, zodat een
 * jaren lange geschiedenis even snel scrolt als tien rijen; de volgende pagina
 * wordt geladen vlak voor je het einde bereikt. Toetsenbord: j en k lopen door
 * de lijst, x selecteert, Enter opent.
 */
export function TransactieLijst({
  rijen,
  vandaag,
  heeftVolgende,
  bezigMetVolgende,
  laadVolgende,
  onOpen,
  selectie,
  onSelecteer,
  renderCategorie,
  metRekening = true,
}: Props) {
  const houder = useRef<HTMLUListElement>(null);
  const items = useMemo(() => metDagen(rijen), [rijen]);
  const focusOp = useRef<string | null>(null);

  const virt = useWindowVirtualizer({
    count: items.length,
    estimateSize: (i) => (items[i]?.soort === 'dag' ? HOOGTE_DAG : HOOGTE_RIJ),
    overscan: 12,
    scrollMargin: houder.current?.offsetTop ?? 0,
    // Een eerste tekening zonder venstermaat (bijvoorbeeld in een test) toont toch een schermvol.
    initialRect: { width: 1000, height: 900 },
    getItemKey: (i) => {
      const item = items[i];
      return item ? (item.soort === 'dag' ? `dag-${item.datum}` : item.t.id) : i;
    },
  });
  const zichtbaar = virt.getVirtualItems();
  const laatsteZichtbaar = zichtbaar.at(-1)?.index ?? -1;

  useEffect(() => {
    if (heeftVolgende && !bezigMetVolgende && laatsteZichtbaar >= items.length - VOORUIT_LADEN) laadVolgende();
  }, [heeftVolgende, bezigMetVolgende, laatsteZichtbaar, items.length, laadVolgende]);

  /** Zet de focus op de knop van een rij en houdt die in beeld; `false` als de rij niet in de DOM staat. */
  const focusOpRij = useCallback((id: string): boolean => {
    const knop = houder.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] [data-rij]`);
    if (!knop) return false;
    knop.focus({ preventScroll: true });
    knop.scrollIntoView({ block: 'nearest' });
    return true;
  }, []);

  // Na een sprong met j of k staat een rij buiten beeld pas na het scrollen in de DOM; dan volgt de focus.
  useEffect(() => {
    if (focusOp.current && focusOpRij(focusOp.current)) focusOp.current = null;
  });

  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTekstveld(document.activeElement)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const actief = document.activeElement?.closest('[data-id]');
      const huidigId =
        actief instanceof HTMLElement && houder.current?.contains(actief) ? actief.dataset.id : undefined;
      const naarRij = (stap: 1 | -1) => {
        const huidig = huidigId ? items.findIndex((i) => i.soort === 'rij' && i.t.id === huidigId) : -1;
        let doel = huidig === -1 ? (stap === 1 ? 0 : items.length - 1) : huidig + stap;
        while (items[doel] && items[doel]?.soort !== 'rij') doel += stap;
        const item = items[doel];
        if (item?.soort !== 'rij') return;
        e.preventDefault();
        if (!focusOpRij(item.t.id)) {
          focusOp.current = item.t.id;
          virt.scrollToIndex(doel, { align: 'auto' });
        }
      };
      if (e.key === 'j') naarRij(1);
      else if (e.key === 'k') naarRij(-1);
      else if (e.key === 'c') {
        // Met een selectie kies je voor allemaal, anders voor de rij waar je staat.
        const bulk = document.querySelector<HTMLElement>('[data-bulk-categorie]');
        const knop =
          bulk ??
          (huidigId
            ? houder.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(huidigId)}"] [data-categorie]`)
            : null);
        if (knop) {
          e.preventDefault();
          knop.click();
        }
      } else if (e.key === 'x' && huidigId && onSelecteer) {
        const item = items.find((i) => i.soort === 'rij' && i.t.id === huidigId);
        if (item?.soort === 'rij' && item.t.indeelbaar) {
          e.preventDefault();
          onSelecteer(item.t, !selectie?.has(item.t.id), false);
        }
      }
    };
    addEventListener('keydown', opToets);
    return () => removeEventListener('keydown', opToets);
  }, [items, virt, onSelecteer, selectie, focusOpRij]);

  return (
    <>
      <ul
        ref={houder}
        aria-label="Transacties"
        className="m-0 list-none p-0"
        style={{ height: virt.getTotalSize(), position: 'relative' }}
      >
        {zichtbaar.map((v) => {
          const item = items[v.index];
          if (!item) return null;
          return (
            <li
              key={v.key}
              data-index={v.index}
              ref={virt.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${v.start - virt.options.scrollMargin}px)`,
              }}
            >
              {item.soort === 'dag' ? (
                // De datum staat ook in de naam van elke regel; de kop is voor wie kijkt.
                <div
                  role="presentation"
                  aria-hidden="true"
                  className="px-2 pt-4 pb-1.5 text-small font-semibold text-ink-3"
                >
                  {dagKop(item.datum, vandaag)}
                </div>
              ) : (
                <TransactieRegel
                  t={item.t}
                  metRekening={metRekening}
                  onOpen={onOpen}
                  geselecteerd={selectie?.has(item.t.id) ?? false}
                  {...(onSelecteer
                    ? { onSelecteer: (aan: boolean, bereik: boolean) => onSelecteer(item.t, aan, bereik) }
                    : {})}
                  {...(renderCategorie ? { categorie: renderCategorie(item.t) } : {})}
                />
              )}
            </li>
          );
        })}
      </ul>
      {bezigMetVolgende ? (
        <div role="status" className="py-4 text-center text-small text-ink-3">
          Meer transacties laden…
        </div>
      ) : null}
    </>
  );
}

/** Grijze regels op de plek van de lijst terwijl de eerste pagina laadt. */
export function LijstLaden() {
  return (
    <div aria-busy="true" className="flex flex-col gap-1">
      <span role="status" className="sr-only">
        Transacties laden…
      </span>
      {Array.from({ length: 9 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: vaste, identieke grijze blokken
        <div key={i} aria-hidden="true" className="grid grid-cols-[36px_1fr_120px] items-center gap-3 px-2 py-2.5">
          <Skelet className="size-9 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skelet className="h-3.5 w-48 max-w-full" />
            <Skelet className="h-3 w-32 max-w-full" />
          </div>
          <Skelet className="h-4 w-20 justify-self-end" />
        </div>
      ))}
    </div>
  );
}
