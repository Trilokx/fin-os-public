import { useId, useMemo, useState } from 'react';
import { Checkbox } from './Checkbox';

/** Een keuzeknop in een filterpaneel; `data-actief` maakt de gekozen vet. */
export const PANEELKNOP =
  'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-body hover:bg-hover data-[actief=true]:font-semibold';

/** Wist accenten en hoofdletters, zodat zoeken in een lijst "cafe" en "Café" gelijk behandelt. */
const plat = (tekst: string): string => tekst.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export interface Keuze {
  waarde: string;
  label: string;
  groep?: string;
}

/** Een lijst met selectievakjes, eventueel met zoekveld en kopjes per groep. */
export function MeerkeuzeLijst({
  keuzes,
  gekozen,
  onChange,
  label,
  zoekbaar = false,
}: {
  keuzes: readonly Keuze[];
  gekozen: readonly string[];
  onChange: (waarden: string[]) => void;
  label: string;
  zoekbaar?: boolean;
}) {
  const [zoek, setZoek] = useState('');
  const basis = useId();
  const zichtbaar = useMemo(() => {
    const t = plat(zoek.trim());
    return t ? keuzes.filter((k) => plat(`${k.label} ${k.groep ?? ''}`).includes(t)) : keuzes;
  }, [keuzes, zoek]);
  const groepen = useMemo(() => {
    const perGroep = new Map<string, Keuze[]>();
    for (const k of zichtbaar) perGroep.set(k.groep ?? '', [...(perGroep.get(k.groep ?? '') ?? []), k]);
    return [...perGroep];
  }, [zichtbaar]);
  const wissel = (waarde: string, aan: boolean) =>
    onChange(aan ? [...gekozen, waarde] : gekozen.filter((g) => g !== waarde));

  return (
    <div>
      {zoekbaar ? (
        <input
          type="search"
          value={zoek}
          onChange={(e) => setZoek(e.target.value)}
          placeholder={`Zoek ${label.toLowerCase()}`}
          aria-label={`Zoek ${label.toLowerCase()}`}
          className="mb-1.5 h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-body outline-none placeholder:text-ink-3 focus:border-ink"
        />
      ) : null}
      <fieldset className="m-0 max-h-[320px] overflow-auto border-0 p-0">
        <legend className="sr-only">{label}</legend>
        {groepen.length === 0 ? (
          <p className="m-0 px-3 py-6 text-center text-small text-ink-3">Niets gevonden.</p>
        ) : null}
        {groepen.map(([groep, leden]) => (
          <div key={groep || 'zonder'}>
            {groep ? (
              <p className="m-0 px-3 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-[0.05em] text-ink-3 uppercase">
                {groep}
              </p>
            ) : null}
            {leden.map((k) => {
              const rijId = `${basis}-${k.waarde}`;
              return (
                <label
                  key={k.waarde}
                  htmlFor={rijId}
                  className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-hover"
                >
                  <Checkbox
                    id={rijId}
                    checked={gekozen.includes(k.waarde)}
                    onCheckedChange={(aan) => wissel(k.waarde, aan)}
                    label={k.label}
                  />
                  <span className="min-w-0 flex-1 truncate text-body">{k.label}</span>
                </label>
              );
            })}
          </div>
        ))}
      </fieldset>
    </div>
  );
}
