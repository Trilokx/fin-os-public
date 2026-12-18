import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { Icon } from '../icons/Icon';
import type { IcoonNaam } from '../icons/iconen';
import { Button } from './Buttons';

/** Een plek waar nog niets staat: zeg wat er hoort te komen en wat je kunt doen. */
export function LegeToestand({
  icoon = 'inbox',
  titel,
  tekst,
  actie,
  className,
}: {
  icoon?: IcoonNaam;
  titel: string;
  tekst?: ReactNode;
  actie?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-col items-center gap-2 px-4 py-8 text-center', className)}>
      <span className="mb-1 grid size-11 place-items-center rounded-control bg-hover text-ink-3">
        <Icon naam={icoon} maat={20} />
      </span>
      <p className="m-0 text-body font-semibold">{titel}</p>
      {tekst ? <p className="m-0 max-w-[46ch] text-small text-ink-3">{tekst}</p> : null}
      {actie ? <div className="mt-2">{actie}</div> : null}
    </div>
  );
}

/** Er ging iets mis: vertel wat, en laat de gebruiker het opnieuw proberen. */
export function Foutmelding({
  titel = 'Er ging iets mis',
  tekst,
  opnieuw,
  className,
}: {
  titel?: string;
  tekst: string;
  opnieuw?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cx('flex flex-col items-center gap-2 px-4 py-8 text-center', className)}>
      <span className="mb-1 grid size-11 place-items-center rounded-control bg-out-wash text-out-ink">
        <Icon naam="alert" maat={20} />
      </span>
      <p className="m-0 text-body font-semibold">{titel}</p>
      <p className="m-0 max-w-[46ch] text-small text-ink-3">{tekst}</p>
      {opnieuw ? (
        <Button className="mt-2" onClick={opnieuw}>
          Opnieuw proberen
        </Button>
      ) : null}
    </div>
  );
}

/** Een grijs blok dat de plek van een getal of grafiek vasthoudt terwijl het laadt. */
export function Skelet({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-lg bg-hover-2', className)} />;
}
