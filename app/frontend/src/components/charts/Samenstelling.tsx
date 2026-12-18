import type { Deel } from '@finos/shared';
import { bedragTekst, euro } from '../../lib/format';
import { Tooltip } from '../ui/Overlays';

/** Hoeveel procent `waarde` van `totaal` is, afgerond op een geheel getal. Alleen voor weergave. */
export const aandeelProcent = (waarde: number, totaal: number): number =>
  totaal > 0 ? Math.round((waarde / totaal) * 100) : 0;

/** "42%", en "<1%" voor een deel dat er wel is maar op een geheel procent nul wordt. */
export const aandeelTekst = (waarde: number, totaal: number): string =>
  waarde > 0 && aandeelProcent(waarde, totaal) === 0 ? '<1%' : `${aandeelProcent(waarde, totaal)}%`;

interface Props {
  delen: readonly Deel[];
  /** Het totaal waar de delen bij optellen; de balk is precies zo breed als dit. */
  totaal: number;
  /** Kleuren van groot naar klein; de laatste herhaalt zich. */
  kleuren: readonly string[];
  /** Waar de balk over gaat: "Bezit", "Schuld". */
  label: string;
}

/**
 * Een gestapelde balk met de samenstelling van een totaal, met daaronder de
 * grootste delen in woorden. Elk deel heeft een kleur en een naam: kleur is
 * nooit het enige onderscheid.
 */
export function Samenstelling({ delen, totaal, kleuren, label }: Props) {
  if (delen.length === 0 || totaal <= 0) return null;
  const kleur = (i: number) => kleuren[Math.min(i, kleuren.length - 1)] ?? 'var(--n3)';
  const beschrijving = delen.map((d) => `${d.naam} ${aandeelTekst(d.waarde, totaal)}`).join(', ');

  return (
    <div>
      <div role="img" aria-label={`${label}: ${beschrijving}`} className="flex h-2.5 gap-0.5">
        {delen.map((d, i) => (
          <Tooltip key={d.sleutel} label={`${d.naam}: ${euro(d.waarde, { dec: false })}`} zijde="top">
            <i
              style={{ width: `${(d.waarde / totaal) * 100}%`, background: kleur(i) }}
              className="block h-full min-w-[3px] rounded-[3px] transition-[opacity,transform] first:rounded-l-full last:rounded-r-full only:rounded-full hover:scale-y-[1.35]"
            />
          </Tooltip>
        ))}
      </div>
      <ul className="m-0 mt-2.5 flex list-none flex-wrap gap-x-3.5 gap-y-1 p-0 text-small text-ink-3">
        {delen.slice(0, 4).map((d, i) => (
          <li key={d.sleutel} className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="inline-block size-2 rounded-[3px]" style={{ background: kleur(i) }} />
            {d.naam}
            <b className="num font-[550] text-ink-2">{aandeelTekst(d.waarde, totaal)}</b>
            <span className="sr-only">, {bedragTekst(d.waarde, { dec: false })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
