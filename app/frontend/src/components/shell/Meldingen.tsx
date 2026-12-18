import type { Melding, MeldingNiveau } from '@finos/shared';
import { cx } from '../../lib/cx';
import { Icon } from '../icons/Icon';
import type { IcoonNaam } from '../icons/iconen';
import { LinkKnop } from '../ui/Buttons';

const ICOON: Record<MeldingNiveau, IcoonNaam> = { fout: 'alert', 'let-op': 'alert', info: 'info', goed: 'check' };
const KLEUR: Record<MeldingNiveau, string> = {
  fout: 'bg-out-wash text-out-ink',
  'let-op': 'bg-warn-wash text-warn-ink',
  info: 'bg-hover text-ink-2',
  goed: 'bg-in-wash text-in-ink',
};
const NIVEAU_TEKST: Record<MeldingNiveau, string> = {
  fout: 'Fout',
  'let-op': 'Let op',
  info: 'Info',
  goed: 'In orde',
};

const ACTIE_PAD = {
  transacties: '/transacties',
  nakijken: '/nakijken',
  rekeningen: '/rekeningen',
  instellingen: '/instellingen',
} as const;
const ACTIE_TEKST = {
  transacties: 'Naar transacties',
  nakijken: 'Naar nakijken',
  rekeningen: 'Naar rekeningen',
  instellingen: 'Naar instellingen',
} as const;

/** Of er iets is dat de gebruiker moet oppakken. */
export const vraagtAandacht = (meldingen: readonly Melding[]): boolean =>
  meldingen.some((m) => m.niveau === 'fout' || m.niveau === 'let-op');

/** Meldingen over de gezondheid van de gegevens, de ernstigste bovenaan. */
export function MeldingenLijst({ meldingen, className }: { meldingen: readonly Melding[]; className?: string }) {
  return (
    <ul className={cx('m-0 flex list-none flex-col p-0', className)}>
      {meldingen.map((m) => (
        <li key={m.sleutel} className="grid grid-cols-[34px_1fr] items-start gap-3 rounded-xl p-2.5">
          <span className={cx('grid size-[34px] place-items-center rounded-[10px]', KLEUR[m.niveau])}>
            <Icon naam={ICOON[m.niveau]} maat={17} />
          </span>
          <div className="min-w-0">
            <p className="m-0 text-[13.5px] leading-snug font-[560]">
              <span className="sr-only">{NIVEAU_TEKST[m.niveau]}: </span>
              {m.titel}
            </p>
            <p className="m-0 mt-0.5 text-small text-ink-3">{m.tekst}</p>
            {m.actie ? (
              <div className="mt-1.5">
                <LinkKnop to={ACTIE_PAD[m.actie]}>{ACTIE_TEKST[m.actie]}</LinkKnop>
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
