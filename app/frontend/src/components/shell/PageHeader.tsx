import { type ReactNode, useEffect } from 'react';
import { palette, sneltoetsLabel } from '../../lib/palette';
import { useDashboard } from '../../lib/queries';
import { usePrivacy, useThema } from '../../lib/weergave';
import { Icon } from '../icons/Icon';
import { IconButton } from '../ui/Buttons';
import { Popover, PopoverTrigger, Tooltip } from '../ui/Overlays';
import { vraagtAandacht } from './Meldingen';
import { RecenteWijzigingenKnop } from './RecenteWijzigingen';
import { GegevensPaneel } from './SyncStatus';

function ZoekKnop() {
  return (
    <button
      type="button"
      onClick={palette.open}
      className="flex h-10 w-[300px] items-center gap-2.5 rounded-control border border-line bg-surface pr-2 pl-[13px] text-ink-3 shadow-1 hover:border-line-strong telefoon:w-auto telefoon:flex-1"
    >
      <Icon naam="search" maat={17} />
      <span className="flex-1 truncate text-left text-[13.5px]">
        <span className="telefoon:hidden">Zoek een pagina of actie</span>
        <span className="hidden telefoon:inline">Zoeken</span>
      </span>
      <kbd className="telefoon:hidden rounded-md border border-line bg-hover px-1.5 py-0.5 font-sans text-[11.5px] font-medium text-ink-3">
        {sneltoetsLabel()}
      </kbd>
    </button>
  );
}

function MeldingenKnop() {
  const { data } = useDashboard();
  const aandacht = data ? vraagtAandacht(data.aandacht) : false;
  return (
    <Popover>
      <Tooltip label="Meldingen">
        <PopoverTrigger asChild>
          <IconButton icoon="bell" label={aandacht ? 'Meldingen, er is aandacht nodig' : 'Meldingen'} pip={aandacht} />
        </PopoverTrigger>
      </Tooltip>
      <GegevensPaneel />
    </Popover>
  );
}

function PrivacyKnop() {
  const { verborgen, wissel } = usePrivacy();
  return (
    <Tooltip label={verborgen ? 'Bedragen tonen' : 'Bedragen verbergen'}>
      <IconButton
        icoon={verborgen ? 'eyeoff' : 'eye'}
        label="Bedragen verbergen"
        aria-pressed={verborgen}
        onClick={wissel}
      />
    </Tooltip>
  );
}

function ThemaKnop() {
  const { thema, wissel } = useThema();
  return (
    <Tooltip label={thema === 'dark' ? 'Licht thema' : 'Donker thema'}>
      <IconButton
        icoon={thema === 'dark' ? 'sun' : 'moon'}
        label={thema === 'dark' ? 'Schakel naar licht thema' : 'Schakel naar donker thema'}
        onClick={wissel}
      />
    </Tooltip>
  );
}

interface Props {
  /** De naam van het scherm: komt in de tabbladtitel en, zonder `titel`, als kop. */
  naam: string;
  titel?: ReactNode;
  sub?: ReactNode;
}

/** De kop van elk scherm: titel en ondertitel links, zoeken, meldingen en weergave rechts. */
export function PageHeader({ naam, titel, sub }: Props) {
  useEffect(() => {
    document.title = naam === 'Dashboard' ? 'Fin OS' : `${naam} · Fin OS`;
  }, [naam]);

  return (
    <header className="mb-[26px] flex flex-wrap items-center justify-between gap-5">
      <div>
        <h1 className="m-0 text-title leading-[1.15] font-[620] tracking-[-0.03em] telefoon:text-2xl">
          {titel ?? naam}
        </h1>
        {sub ? <p className="m-0 mt-1.5 text-body text-ink-3">{sub}</p> : null}
      </div>
      <div className="flex items-center gap-2 telefoon:w-full">
        <ZoekKnop />
        <MeldingenKnop />
        <RecenteWijzigingenKnop />
        <PrivacyKnop />
        <ThemaKnop />
      </div>
    </header>
  );
}
