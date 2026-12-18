import type { Transactie } from '@finos/shared';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons/Icon';
import { Amount } from '../../components/ui/Amount';
import { Avatar, tintVan } from '../../components/ui/Avatar';
import { Checkbox } from '../../components/ui/Checkbox';
import { cx } from '../../lib/cx';
import { bedragTekst, langeDatum } from '../../lib/format';

/** Dezelfde tinten als de initialen; een categoriegroep houdt overal dezelfde kleur. */
const PIL_TINT = [
  'bg-t0-bg text-t0-fg',
  'bg-t1-bg text-t1-fg',
  'bg-t2-bg text-t2-fg',
  'bg-t3-bg text-t3-fg',
  'bg-t4-bg text-t4-fg',
  'bg-t5-bg text-t5-fg',
  'bg-t6-bg text-t6-fg',
] as const;

const PIL =
  'inline-flex h-7 max-w-full items-center gap-1.5 rounded-full px-3 text-[12.5px] font-[540] whitespace-nowrap';

/** De categorie van een transactie als pil; zonder categorie een uitnodiging om er een te kiezen. */
export function CategoriePil({ t, kleinTonen = false }: { t: Transactie; kleinTonen?: boolean }) {
  if (t.categorie) {
    return (
      <span className={cx(PIL, PIL_TINT[tintVan(t.groep ?? t.categorie)])}>
        <span className="truncate">{t.categorie}</span>
      </span>
    );
  }
  if (t.soort === 'geen') {
    return (
      <span className={cx(PIL, 'bg-warn-wash text-warn-ink')}>
        <Icon naam="tag" maat={13} />
        <span>Indelen</span>
      </span>
    );
  }
  return <span className={cx('text-small text-ink-3', kleinTonen && 'sr-only')}>Geen categorie nodig</span>;
}

/** Zegt in woorden wat een transactie voor je cijfers betekent, voor het detailpaneel en schermlezers. */
export function soortUitleg(t: Transactie): string {
  switch (t.soort) {
    case 'in':
      return 'Telt mee als inkomen';
    case 'uit':
      return t.bedrag > 0 ? 'Telt mee als teruggave op een uitgave' : 'Telt mee als uitgave';
    case 'intern':
      return t.overboeking
        ? 'Geld tussen je eigen rekeningen: telt nergens mee'
        : 'Sparen of vermogen: telt niet als uitgave';
    case 'geen':
      return 'Nog geen categorie: telt nog niet mee';
  }
}

interface Props {
  t: Transactie;
  /** Toon de rekening in de regel eronder; op de pagina van één rekening is dat overbodig. */
  metRekening?: boolean;
  geselecteerd?: boolean;
  onSelecteer?: (aan: boolean, bereik: boolean) => void;
  onOpen: (t: Transactie) => void;
  /** Vervangt de categoriepil, bijvoorbeeld door een knop die de categoriekiezer opent. */
  categorie?: ReactNode;
  /** Voor een smalle kaart: geen selectiekolom, de categorie onder de naam (zoals op een telefoon). */
  compact?: boolean;
}

/**
 * Eén transactie in de lijst. De hele regel is klikbaar (een knop over de regel
 * heen); het selectievakje en de categoriepil staan erboven en werken los.
 */
export function TransactieRegel({
  t,
  metRekening = true,
  geselecteerd = false,
  onSelecteer,
  onOpen,
  categorie,
  compact = false,
}: Props) {
  const tweede = [metRekening ? t.rekening : null, t.omschrijving ?? t.bank ?? t.notitie].filter(Boolean).join(' · ');
  const halve = t.overboeking !== null && !t.overboeking.gekoppeld;

  return (
    <div
      data-id={t.id}
      className={cx(
        'group/regel relative grid items-center gap-x-3 rounded-[14px] px-2 py-2.5 transition-colors',
        compact
          ? 'grid-cols-[36px_minmax(0,1fr)_auto]'
          : 'grid-cols-[28px_36px_minmax(0,1fr)_minmax(0,200px)_116px] telefoon:grid-cols-[36px_minmax(0,1fr)_auto]',
        geselecteerd ? 'bg-hover-2' : 'hover:bg-hover',
      )}
    >
      {onSelecteer && t.indeelbaar ? (
        <span
          className={cx(
            'relative z-10 grid place-items-center telefoon:hidden',
            geselecteerd
              ? 'opacity-100'
              : 'opacity-0 group-focus-within/regel:opacity-100 group-hover/regel:opacity-100',
          )}
        >
          <Checkbox
            checked={geselecteerd}
            onCheckedChange={(aan) => onSelecteer(aan, false)}
            onClick={(e) => {
              // Met shift een bereik kiezen: het vakje zelf doet dan niets.
              if (e.shiftKey) {
                e.preventDefault();
                onSelecteer(!geselecteerd, true);
              }
            }}
            label={`Selecteer ${t.naam}, ${langeDatum(t.datum)}`}
          />
        </span>
      ) : compact ? null : (
        <span className="telefoon:hidden" />
      )}
      <Avatar
        naam={t.naam}
        overboeking={t.overboeking !== null}
        logo={t.logo}
        categorie={t.categorie}
        groep={t.groep}
      />
      <div className="min-w-0">
        <button
          type="button"
          data-rij
          onClick={() => onOpen(t)}
          aria-label={`${t.naam}, ${bedragTekst(t.bedrag, { plus: true })}, ${langeDatum(t.datum)}${t.eenmalig ? ', eenmalig' : ''}. Toon details`}
          className="block max-w-full truncate text-left text-[14px] font-[560] outline-offset-4 after:absolute after:inset-0 after:content-['']"
        >
          {t.naam}
          {t.splitsing ? <span className="ml-2 text-small font-normal text-ink-3">Gesplitst</span> : null}
          {t.eenmalig ? (
            <span className="ml-2 rounded-full bg-hover px-2 py-0.5 text-micro font-[540] text-ink-2">Eenmalig</span>
          ) : null}
        </button>
        <p className="m-0 flex items-center gap-1.5 truncate text-small text-ink-3">
          {halve ? (
            <span className="inline-flex flex-none items-center gap-1 text-warn-ink">
              <Icon naam="alert" maat={13} />
              De andere helft ontbreekt
            </span>
          ) : null}
          <span className="truncate">{tweede || ' '}</span>
        </p>
      </div>
      <div
        className={cx(
          'relative z-10 min-w-0',
          compact ? 'col-start-2 row-start-2 mt-1' : 'telefoon:col-start-2 telefoon:row-start-2 telefoon:mt-1',
        )}
      >
        {categorie ?? <CategoriePil t={t} />}
      </div>
      <div
        className={cx('text-right', compact ? 'col-start-3 row-start-1' : 'telefoon:col-start-3 telefoon:row-start-1')}
      >
        <Amount
          centen={t.bedrag}
          opties={{ plus: true }}
          toon={t.soort === 'intern' ? 'gedempt' : 'auto'}
          className="text-[14.5px] font-semibold"
        />
      </div>
    </div>
  );
}
