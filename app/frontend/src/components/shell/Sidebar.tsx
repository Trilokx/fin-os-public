import { Link } from '@tanstack/react-router';
import { DropdownMenu } from 'radix-ui';
import { cx } from '../../lib/cx';
import { type NavItem as Item, NAVIGATIE } from '../../lib/navigatie';
import { useDashboard } from '../../lib/queries';
import { Icon } from '../icons/Icon';
import { Logo } from './Logo';
import { SyncStatus } from './SyncStatus';

const NAV_KLASSE = cx(
  'group flex h-[38px] w-full items-center gap-3 rounded-[11px] px-3 font-medium text-ink-2 transition-colors',
  'hover:bg-hover hover:text-ink',
  'aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-[0_0_0_1px_var(--line),var(--sh-1)]',
);

/** In de onderbalk van een telefoon: icoon boven de naam, geen vlak om de actieve pagina. */
const ONDERBALK_KLASSE = cx(
  NAV_KLASSE,
  'h-[52px] w-auto min-w-16 flex-col justify-center gap-[3px] px-1.5 text-[11px]',
  'aria-[current=page]:bg-transparent aria-[current=page]:shadow-none',
);

/** Het aantal transacties dat nog een categorie nodig heeft, als teller bij Transacties. */
function useTeBeoordelen(): number {
  const { data } = useDashboard();
  return data?.teBeoordelen.aantal ?? 0;
}

function NavLink({ item, onderbalk = false }: { item: Item; onderbalk?: boolean }) {
  const teBeoordelen = useTeBeoordelen();
  const teller = item.to === '/nakijken' ? teBeoordelen : 0;
  return (
    <Link to={item.to} className={onderbalk ? ONDERBALK_KLASSE : NAV_KLASSE} activeOptions={{ exact: item.to === '/' }}>
      <span className="relative">
        <Icon naam={item.icoon} maat={18} className="text-ink-3 transition-colors group-aria-[current=page]:text-ink" />
        {teller > 0 && onderbalk ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-1 size-[7px] rounded-full bg-out ring-2 ring-bg"
          />
        ) : null}
      </span>
      {item.label}
      {teller > 0 ? (
        <>
          <span
            aria-hidden="true"
            className={cx(
              'num ml-auto rounded-full bg-warn-wash px-2 py-px text-micro font-semibold text-warn-ink',
              onderbalk && 'hidden',
            )}
          >
            {teller}
          </span>
          <span className="sr-only">, {teller} te beoordelen</span>
        </>
      ) : null}
    </Link>
  );
}

const groep = (g: Item['groep']) => NAVIGATIE.filter((n) => n.groep === g);

/** "Meer" in de onderbalk: de pagina's die er niet in passen. */
function MeerMenu() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={ONDERBALK_KLASSE}>
          <Icon naam="more" maat={18} className="text-ink-3" />
          Meer
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="z-[80] min-w-[220px] rounded-2xl bg-surface p-1.5 shadow-pop data-[state=open]:animate-[pop-in_0.16s_var(--ease-uit)]"
        >
          {NAVIGATIE.filter((n) => !n.mobiel).map((n) => (
            <DropdownMenu.Item key={n.to} asChild>
              <Link
                to={n.to}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-body outline-none data-[highlighted]:bg-hover"
              >
                <Icon naam={n.icoon} maat={18} className="text-ink-3" />
                {n.label}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * Links het hoofdmenu; op een telefoon een balk onderaan met vier pagina's en
 * "Meer". Twee aparte menu's in plaats van één dat van vorm verandert: zo is
 * er op elk scherm precies één in de leesvolgorde van schermlezers.
 */
export function Sidebar() {
  return (
    <aside
      aria-label="Menu"
      className={cx(
        'sticky top-0 flex h-screen flex-col border-r border-line px-3 pt-[22px] pb-4',
        'telefoon:fixed telefoon:inset-x-0 telefoon:top-auto telefoon:bottom-0 telefoon:z-30 telefoon:h-auto',
        'telefoon:border-t telefoon:border-r-0 telefoon:bg-bg',
        'telefoon:px-2 telefoon:pt-1.5 telefoon:pb-[calc(6px+env(safe-area-inset-bottom))]',
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col telefoon:hidden">
        <Link to="/" aria-label="Fin OS, naar het dashboard" className="px-3 pb-[26px]">
          <Logo />
        </Link>
        <nav aria-label="Overzicht" className="flex flex-col gap-0.5">
          {groep('overzicht').map((n) => (
            <NavLink key={n.to} item={n} />
          ))}
        </nav>
        <nav aria-label="Plannen" className="mt-[18px] flex flex-col gap-0.5">
          {groep('plannen').map((n) => (
            <NavLink key={n.to} item={n} />
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1.5">
          <SyncStatus />
          <nav aria-label="Beheer" className="flex flex-col gap-0.5">
            {groep('beheer').map((n) => (
              <NavLink key={n.to} item={n} />
            ))}
          </nav>
        </div>
      </div>

      <nav aria-label="Hoofdmenu" className="hidden items-stretch justify-around telefoon:flex">
        {NAVIGATIE.filter((n) => n.mobiel).map((n) => (
          <NavLink key={n.to} item={n} onderbalk />
        ))}
        <MeerMenu />
      </nav>
    </aside>
  );
}
