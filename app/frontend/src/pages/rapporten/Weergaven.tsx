import type { RapportVraag, RapportWeergave } from '@finos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { Button } from '../../components/ui/Buttons';
import { Popover, PopoverInhoud, PopoverTrigger } from '../../components/ui/Overlays';
import { toon } from '../../components/ui/Toast';
import { bewaarWeergave, haalWeergaven, verwijderWeergave } from '../../lib/api';

const SLEUTEL = ['rapport-weergaven'] as const;

interface Props {
  /** Wat er nu op het scherm staat; dat wordt bewaard. */
  vraag: RapportVraag;
  onKies: (weergave: RapportWeergave) => void;
}

/**
 * Bewaarde weergaven: een rapport met een naam, om later met één klik terug te
 * halen. Ze staan in de app-map, niet in Actual. Dezelfde naam opnieuw
 * bewaren werkt die weergave bij.
 */
export function Weergaven({ vraag, onKies }: Props) {
  const [open, setOpen] = useState(false);
  const [naam, setNaam] = useState('');
  const veld = useId();
  const client = useQueryClient();
  const lijst = useQuery({ queryKey: SLEUTEL, queryFn: haalWeergaven, enabled: open });
  const bewaar = useMutation({
    mutationFn: bewaarWeergave,
    onSuccess: (w) => {
      setNaam('');
      toon(`Weergave "${w.naam}" bewaard.`);
      void client.invalidateQueries({ queryKey: SLEUTEL });
    },
    onError: (fout) => toon(`Bewaren mislukt. ${fout.message}`),
  });
  const verwijder = useMutation({
    mutationFn: verwijderWeergave,
    onSuccess: (data) => client.setQueryData(SLEUTEL, data),
    onError: (fout) => toon(`Verwijderen mislukt. ${fout.message}`),
  });

  const opslaan = (e: FormEvent) => {
    e.preventDefault();
    const schoon = naam.trim();
    if (schoon) bewaar.mutate({ naam: schoon, vraag });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 text-[13px] font-[540] text-ink-2 hover:border-ink-3"
        >
          <Icon naam="star" maat={15} />
          Weergaven
        </button>
      </PopoverTrigger>
      <PopoverInhoud aria-label="Bewaarde weergaven" align="end" className="w-[min(340px,calc(100vw-24px))] p-2">
        <h2 className="m-0 px-2 pt-1.5 pb-1 text-[11.5px] font-semibold tracking-[0.05em] text-ink-3 uppercase">
          Bewaarde weergaven
        </h2>
        {lijst.data ? (
          lijst.data.weergaven.length > 0 ? (
            <ul className="m-0 max-h-[260px] list-none overflow-auto p-0">
              {lijst.data.weergaven.map((w) => (
                <li key={w.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onKies(w);
                      setOpen(false);
                    }}
                    className="flex h-10 min-w-0 flex-1 items-center rounded-xl px-2 text-left text-body hover:bg-hover"
                  >
                    <span className="truncate">{w.naam}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Verwijder weergave ${w.naam}`}
                    disabled={verwijder.isPending}
                    onClick={() => verwijder.mutate(w.id)}
                    className="grid size-9 flex-none place-items-center rounded-xl text-ink-3 hover:bg-hover hover:text-ink"
                  >
                    <Icon naam="x" maat={15} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 px-2 py-2 text-small text-ink-3">Nog niets bewaard.</p>
          )
        ) : (
          <p className="m-0 px-2 py-2 text-small text-ink-3">
            {lijst.isError ? lijst.error.message : 'Bezig met laden…'}
          </p>
        )}
        <form onSubmit={opslaan} className="mt-1.5 border-t border-line px-1 pt-3 pb-1">
          <label htmlFor={veld} className="text-small text-ink-3">
            Bewaar wat je nu ziet als
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={veld}
              value={naam}
              maxLength={60}
              onChange={(e) => setNaam(e.target.value)}
              placeholder="Bijvoorbeeld: Boodschappen dit jaar"
              className="h-10 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-body outline-none placeholder:text-ink-3 focus:border-ink"
            />
            <Button type="submit" variant="primair" disabled={!naam.trim() || bewaar.isPending} className="h-10">
              Bewaar
            </Button>
          </div>
        </form>
      </PopoverInhoud>
    </Popover>
  );
}
