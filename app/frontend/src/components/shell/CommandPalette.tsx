import { useNavigate } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { type ReactNode, useEffect, useState } from 'react';
import { NAVIGATIE } from '../../lib/navigatie';
import { palette, usePaletteOpen } from '../../lib/palette';
import { useDoelen, useOpties, useVernieuw } from '../../lib/queries';
import { usePrivacy, useThema } from '../../lib/weergave';
import { Icon } from '../icons/Icon';
import type { IcoonNaam } from '../icons/iconen';
import { toon } from '../ui/Toast';

const ITEM = 'flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-body data-[selected=true]:bg-hover';
const GROEP =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[11.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.05em] [&_[cmdk-group-heading]]:text-ink-3 [&_[cmdk-group-heading]]:uppercase';

function Item({
  icoon,
  children,
  rechts,
  ...rest
}: {
  icoon: IcoonNaam;
  children: ReactNode;
  rechts?: string;
  value: string;
  keywords?: string[];
  /** Altijd tonen, ook als de zoektekst er niet op lijkt (zoals 'zoek in transacties'). */
  forceMount?: boolean;
  onSelect: () => void;
}) {
  return (
    <Command.Item className={ITEM} {...rest}>
      <Icon naam={icoon} maat={18} className="text-ink-3" />
      <span>{children}</span>
      {rechts ? <span className="ml-auto text-small text-ink-3">{rechts}</span> : null}
    </Command.Item>
  );
}

/**
 * Zoeken en acties op het toetsenbord: Ctrl K (⌘K op een Mac) opent het,
 * pijltjes kiezen, Enter voert uit, Esc sluit. Met een zoekwoord kun je ook meteen
 * in je transacties zoeken.
 */
export function CommandPalette() {
  const open = usePaletteOpen();
  const navigate = useNavigate();
  const { thema, wissel: wisselThema } = useThema();
  const { verborgen, wissel: wisselPrivacy } = usePrivacy();
  const vernieuw = useVernieuw();
  const [zoek, setZoek] = useState('');
  const opties = useOpties().data;
  const doelen = useDoelen().data;
  // Rekeningen, categorieën en doelen pas tonen als je iets typt: anders wordt de lijst te lang.
  const zoekt = zoek.trim().length >= 2;

  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        palette.wissel();
      }
    };
    addEventListener('keydown', opToets);
    return () => removeEventListener('keydown', opToets);
  }, []);

  const doe = (actie: () => void) => () => {
    palette.sluit();
    actie();
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) palette.open();
        else {
          palette.sluit();
          setZoek('');
        }
      }}
      label="Zoeken en acties"
      loop
      overlayClassName="fixed inset-0 z-[84] bg-[var(--veil)] animate-[veil-in_0.2s_ease-out]"
      contentClassName="fixed top-[14vh] left-1/2 z-[85] w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-[20px] bg-surface shadow-pop animate-[pop-in_0.16s_var(--ease-uit)]"
    >
      <Command.Input
        placeholder="Zoek een pagina, actie of transactie"
        aria-label="Zoeken"
        value={zoek}
        onValueChange={setZoek}
        className="h-[58px] w-full border-0 border-b border-line bg-transparent px-[22px] text-base outline-none placeholder:text-ink-3"
      />
      <Command.List className="max-h-[380px] overflow-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-small text-ink-3">Niets gevonden.</Command.Empty>
        <Command.Group heading="Pagina's" className={GROEP}>
          {NAVIGATIE.map((n) => (
            <Item key={n.to} value={n.label} icoon={n.icoon} onSelect={doe(() => void navigate({ to: n.to }))}>
              {n.label}
            </Item>
          ))}
        </Command.Group>
        <Command.Group heading="Acties" className={GROEP}>
          <Item
            value="Thema wisselen"
            keywords={['donker', 'licht', 'uiterlijk', 'dark']}
            icoon={thema === 'dark' ? 'sun' : 'moon'}
            rechts={thema === 'dark' ? 'Nu donker' : 'Nu licht'}
            onSelect={doe(wisselThema)}
          >
            Thema wisselen
          </Item>
          <Item
            value="Bedragen verbergen of tonen"
            keywords={['privacy', 'onscherp', 'blur']}
            icoon={verborgen ? 'eyeoff' : 'eye'}
            rechts={verborgen ? 'Nu verborgen' : 'Nu zichtbaar'}
            onSelect={doe(wisselPrivacy)}
          >
            Bedragen verbergen of tonen
          </Item>
          <Item
            value="Gegevens nu verversen"
            keywords={['synchroniseren', 'sync', 'actual', 'vernieuwen']}
            icoon="repeat"
            onSelect={doe(() =>
              vernieuw.mutate(undefined, {
                onSuccess: () => toon('Gegevens ververst.'),
                onError: (e) => toon(e.message),
              }),
            )}
          >
            Gegevens nu verversen
          </Item>
        </Command.Group>
        {zoekt && opties ? (
          <Command.Group heading="Rekeningen" className={GROEP}>
            {opties.rekeningen
              .filter((r) => !r.gesloten)
              .map((r) => (
                <Item
                  key={r.id}
                  value={`rekening ${r.naam}`}
                  icoon="bank"
                  onSelect={doe(() => void navigate({ to: '/rekeningen/$id', params: { id: r.id } }))}
                >
                  {r.naam}
                </Item>
              ))}
          </Command.Group>
        ) : null}
        {zoekt && opties ? (
          <Command.Group heading="Categorieën" className={GROEP}>
            {opties.categorieen
              .filter((c) => !c.verborgen && !c.groepId.startsWith('~'))
              .map((c) => (
                <Item
                  key={c.id}
                  value={`categorie ${c.naam} ${c.groep}`}
                  icoon="tag"
                  rechts={c.groep}
                  onSelect={doe(() => void navigate({ to: '/transacties', search: { categorie: [c.id] } }))}
                >
                  {c.naam}
                </Item>
              ))}
          </Command.Group>
        ) : null}
        {zoekt && doelen ? (
          <Command.Group heading="Doelen" className={GROEP}>
            {doelen.doelen.map((d) => (
              <Item
                key={d.id}
                value={`doel ${d.naam}`}
                icoon="goal"
                onSelect={doe(() => void navigate({ to: '/doelen' }))}
              >
                {d.naam}
              </Item>
            ))}
          </Command.Group>
        ) : null}
        {zoekt ? (
          <Command.Group heading="Transacties" className={GROEP} forceMount>
            <Item
              value={`zoek-in-transacties ${zoek}`}
              forceMount
              icoon="search"
              onSelect={doe(() => void navigate({ to: '/transacties', search: { q: zoek.trim() } }))}
            >
              Zoek “{zoek.trim()}” in transacties
            </Item>
          </Command.Group>
        ) : null}
      </Command.List>
      <div className="flex gap-4 border-t border-line px-[18px] py-2.5 text-micro text-ink-3">
        <span>↑ ↓ kiezen</span>
        <span>↵ uitvoeren</span>
        <span>esc sluiten</span>
      </div>
    </Command.Dialog>
  );
}
