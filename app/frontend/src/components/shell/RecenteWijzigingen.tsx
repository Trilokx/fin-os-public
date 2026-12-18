import type { WijzigingGroep } from '@finos/shared';
import { useState } from 'react';
import { tijdstipTekst } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';
import { useOpties, useWijzigingen } from '../../lib/queries';
import { IconButton } from '../ui/Buttons';
import { Popover, PopoverInhoud, PopoverTrigger, Tooltip } from '../ui/Overlays';

/** De dag van vandaag in Nederland, als de server hem (nog) niet heeft gegeven. */
const vandaagHier = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());

function Regel({ g, vandaag }: { g: WijzigingGroep; vandaag: string }) {
  const terug = useTerugdraaien();
  const bezig = terug.isPending && terug.variables === g.id;
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl p-2.5">
      <div className="min-w-0">
        <p className="m-0 text-[13.5px] leading-snug font-[560] break-words">{g.omschrijving}</p>
        <p className="m-0 mt-0.5 text-small text-ink-3">
          {g.teruggedraaid
            ? `Teruggedraaid ${tijdstipTekst(g.teruggedraaid, vandaag)}`
            : tijdstipTekst(g.tijd, vandaag)}
        </p>
      </div>
      {g.teruggedraaid ? null : (
        <button
          type="button"
          disabled={terug.isPending}
          onClick={() => terug.mutate(g.id)}
          aria-label={`${g.omschrijving} terugdraaien`}
          className="h-8 flex-none rounded-control border border-line px-3 text-[13px] font-[560] hover:border-line-strong disabled:opacity-60"
        >
          {bezig ? 'Bezig…' : 'Terugdraaien'}
        </button>
      )}
    </li>
  );
}

function Paneel() {
  const { data, isError, error } = useWijzigingen(true);
  const vandaag = useOpties().data?.vandaag ?? vandaagHier();
  return (
    <PopoverInhoud aria-label="Recente wijzigingen">
      <h2 className="m-0 px-3 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-[0.05em] text-ink-3 uppercase">
        Recente wijzigingen
      </h2>
      {data ? (
        data.groepen.length > 0 ? (
          <ul className="m-0 flex max-h-[min(420px,60vh)] list-none flex-col overflow-auto p-0">
            {data.groepen.map((g) => (
              <Regel key={g.id} g={g} vandaag={vandaag} />
            ))}
          </ul>
        ) : (
          <p className="m-0 px-3 py-3 text-small text-ink-3">Nog geen wijzigingen via de app.</p>
        )
      ) : (
        <p className="m-0 px-3 py-3 text-small text-ink-3">{isError ? error.message : 'Bezig met laden…'}</p>
      )}
      <p className="m-0 border-t border-line px-3 pt-2.5 pb-1.5 text-micro text-ink-3">
        Wat je intussen zelf anders hebt gezet, blijft staan.
      </p>
    </PopoverInhoud>
  );
}

/** Knop in de kop: de laatste wijzigingen via de app, elk terug te draaien. */
export function RecenteWijzigingenKnop() {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="Recente wijzigingen">
        <PopoverTrigger asChild>
          <IconButton icoon="undo" label="Recente wijzigingen" />
        </PopoverTrigger>
      </Tooltip>
      {open ? <Paneel /> : null}
    </Popover>
  );
}
