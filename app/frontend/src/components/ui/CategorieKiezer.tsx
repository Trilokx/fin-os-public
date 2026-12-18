import type { Opties } from '@finos/shared';
import { Command } from 'cmdk';
import { type ReactElement, useMemo, useState } from 'react';
import { Icon } from '../icons/Icon';
import { Popover, PopoverInhoud, PopoverTrigger } from './Overlays';

type Categorie = Opties['categorieen'][number];

interface Props {
  categorieen: readonly Categorie[];
  /** De categorie die nu is gekozen, of `null`. */
  gekozen: string | null;
  /** Bij een bedrag erbij: geld dat binnenkomt zet inkomsten bovenaan, geld dat uitgaat de uitgaven. */
  bedrag?: number;
  /** Bied ook "Categorie weghalen" aan (alleen zinvol als er nu een categorie is). */
  metWeghalen?: boolean;
  onKies: (categorie: string | null) => void;
  /** Aan welke kant van de knop het paneel opent; standaard eronder, en het klapt om als er geen ruimte is. */
  zijde?: 'top' | 'bottom';
  /** De knop die het paneel opent. */
  children: ReactElement;
}

const ITEM = 'flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-body data-[selected=true]:bg-hover';
const KOP =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.05em] [&_[cmdk-group-heading]]:text-ink-3 [&_[cmdk-group-heading]]:uppercase';

/** De categorieën per groep, in de volgorde van de server; inkomstengroepen eerst of laatst naar gelang het bedrag. */
export function groepeer(categorieen: readonly Categorie[], bedrag: number | undefined) {
  const perGroep = new Map<string, { naam: string; inkomen: boolean; leden: Categorie[] }>();
  for (const c of categorieen) {
    if (c.verborgen) continue;
    const g = perGroep.get(c.groepId) ?? { naam: c.groep, inkomen: c.inkomen, leden: [] };
    g.leden.push(c);
    perGroep.set(c.groepId, g);
  }
  const groepen = [...perGroep.entries()].map(([id, g]) => ({ id, ...g }));
  // Stabiel sorteren: alleen de inkomstengroepen schuiven.
  const inkomstenEerst = (bedrag ?? -1) > 0;
  return [...groepen].sort(
    (a, b) => Number(inkomstenEerst ? b.inkomen : a.inkomen) - Number(inkomstenEerst ? a.inkomen : b.inkomen),
  );
}

/**
 * Een paneel om een categorie te kiezen: zoeken op naam of groep, pijltjes en
 * Enter, of klikken. De hoofdletters en accenten doen er niet toe.
 */
export function CategorieKiezer({
  categorieen,
  gekozen,
  bedrag,
  metWeghalen = false,
  onKies,
  zijde = 'bottom',
  children,
}: Props) {
  const [open, setOpen] = useState(false);
  const groepen = useMemo(() => groepeer(categorieen, bedrag), [categorieen, bedrag]);
  const kies = (id: string | null) => {
    setOpen(false);
    onKies(id);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverInhoud align="start" side={zijde} className="w-[min(340px,calc(100vw-24px))] p-0">
        <Command label="Zoek een categorie" loop>
          <Command.Input
            placeholder="Zoek een categorie"
            aria-label="Zoek een categorie"
            className="h-12 w-full border-0 border-b border-line bg-transparent px-4 text-body outline-none placeholder:text-ink-3"
          />
          <Command.List className="max-h-[320px] overflow-auto p-1.5">
            <Command.Empty className="px-3 py-6 text-center text-small text-ink-3">Niets gevonden.</Command.Empty>
            {metWeghalen && gekozen ? (
              <Command.Group>
                <Command.Item value="weghalen categorie verwijderen leeg" className={ITEM} onSelect={() => kies(null)}>
                  <Icon naam="x" maat={16} className="text-ink-3" />
                  Categorie weghalen
                </Command.Item>
              </Command.Group>
            ) : null}
            {groepen.map((g) => (
              <Command.Group key={g.id} heading={g.naam} className={KOP}>
                {g.leden.map((c) => (
                  <Command.Item
                    key={c.id}
                    value={`${c.naam} ${g.naam}`}
                    keywords={[g.naam]}
                    className={ITEM}
                    onSelect={() => kies(c.id)}
                  >
                    <span className="flex-1 truncate">{c.naam}</span>
                    {c.id === gekozen ? <Icon naam="check" maat={16} className="text-ink" /> : null}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </PopoverInhoud>
    </Popover>
  );
}
