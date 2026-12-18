import { cx } from '../../lib/cx';
import { tijdstipTekst } from '../../lib/format';
import { useDashboard, useVernieuw } from '../../lib/queries';
import { Button } from '../ui/Buttons';
import { Popover, PopoverInhoud, PopoverTrigger } from '../ui/Overlays';
import { toon } from '../ui/Toast';
import { MeldingenLijst, vraagtAandacht } from './Meldingen';

type Stip = 'in' | 'warn' | 'out' | 'stil';

const STIP_KLASSE: Record<Stip, string> = {
  in: 'bg-in ring-in-wash',
  warn: 'bg-warn ring-warn-wash',
  out: 'bg-out ring-out-wash',
  stil: 'bg-n3 ring-hover-2',
};

/** Hoe staan de gegevens ervoor, in één oogopslag: een stip, een woord en het laatste synchronisatiemoment. */
function useStand(): { stip: Stip; titel: string; sub: string } {
  const q = useDashboard();
  if (q.data) {
    const { aandacht, meta } = q.data;
    const sync = meta.sync ? `Sync ${tijdstipTekst(meta.sync, meta.vandaag)}` : 'Nog niet gesynchroniseerd';
    if (q.isRefetchError) return { stip: 'warn', titel: 'Verversen mislukt', sub: 'Je ziet de vorige stand' };
    if (aandacht.some((m) => m.niveau === 'fout')) return { stip: 'out', titel: 'Aandacht nodig', sub: sync };
    if (vraagtAandacht(aandacht)) return { stip: 'warn', titel: 'Aandacht nodig', sub: sync };
    return { stip: 'in', titel: 'Alles bijgewerkt', sub: sync };
  }
  if (q.isError) return { stip: 'out', titel: 'Geen verbinding', sub: 'De server antwoordt niet' };
  return { stip: 'stil', titel: 'Laden…', sub: ' ' };
}

/** De inhoud van het gegevens-paneel: meldingen, en de knop om nu te verversen. */
export function GegevensPaneel() {
  const { data, isError, error } = useDashboard();
  const vernieuw = useVernieuw();
  return (
    <PopoverInhoud aria-label="Gegevens en meldingen">
      <h2 className="m-0 px-3 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-[0.05em] text-ink-3 uppercase">
        Gegevens
      </h2>
      {data ? (
        <MeldingenLijst meldingen={data.aandacht} />
      ) : (
        <p className="m-0 px-3 py-3 text-small text-ink-3">{isError ? error.message : 'Bezig met laden…'}</p>
      )}
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-line px-3 pt-2.5 pb-1.5">
        <span className="text-micro text-ink-3">
          {data ? `Geladen ${tijdstipTekst(data.meta.geladen, data.meta.vandaag)}` : ''}
        </span>
        <Button
          className="h-9 px-3.5"
          disabled={vernieuw.isPending}
          onClick={() =>
            vernieuw.mutate(undefined, {
              onSuccess: () => toon('Gegevens ververst.'),
              onError: (e) => toon(e.message),
            })
          }
        >
          {vernieuw.isPending ? 'Bezig…' : 'Nu verversen'}
        </Button>
      </div>
    </PopoverInhoud>
  );
}

/** Onderaan de zijbalk: de stand van de gegevens; klik voor de details. */
export function SyncStatus() {
  const { stip, titel, sub } = useStand();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center gap-2.5 rounded-[14px] border border-line bg-surface px-3 py-2.5 text-left shadow-1 hover:border-line-strong"
        >
          <span aria-hidden="true" className={cx('size-2 flex-none rounded-full ring-[3px]', STIP_KLASSE[stip])} />
          <span className="flex min-w-0 flex-col leading-tight">
            <b className="text-small font-semibold">{titel}</b>
            <small className="text-micro text-ink-3">{sub}</small>
          </span>
        </button>
      </PopoverTrigger>
      <GegevensPaneel />
    </Popover>
  );
}
