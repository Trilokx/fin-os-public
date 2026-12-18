import type { Transactie } from '@finos/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button } from '../../components/ui/Buttons';
import { Sheet } from '../../components/ui/Sheet';
import { Foutmelding, LegeToestand } from '../../components/ui/Toestanden';
import { bedragTekst, meervoud } from '../../lib/format';
import { useIndelen } from '../../lib/indelen';
import { useOpties, useTransactie, useTransacties } from '../../lib/queries';
import { aantalFilters, filterNaarVraag, filterVan, type TransactieFilter } from '../../lib/transactiefilter';
import { BulkBalk } from './BulkBalk';
import { CategorieKnop } from './CategorieKnop';
import { DetailActies } from './DetailActies';
import { Filterbalk } from './Filterbalk';
import { TransactieDetail } from './TransactieDetail';
import { LijstLaden, TransactieLijst } from './TransactieLijst';

const getal = new Intl.NumberFormat('nl-NL');

export function TransactiesPage() {
  const zoek = useSearch({ from: '/transacties' });
  const navigate = useNavigate({ from: '/transacties' });
  const filter = useMemo(() => filterVan(zoek), [zoek]);
  const vraag = useMemo(() => filterNaarVraag(filter), [filter]);
  const opties = useOpties();
  const q = useTransacties(vraag);

  const rijen = useMemo(() => q.data?.pages.flatMap((p) => p.rijen) ?? [], [q.data]);
  const eerste = q.data?.pages[0];
  const vandaag = opties.data?.vandaag ?? '';

  const zetFilter = useCallback(
    (nieuw: TransactieFilter) => {
      // Een ander filter sluit het detailpaneel niet; alleen wat je erin ziet kan wijzigen.
      void navigate({ search: (vorig) => ({ ...nieuw, ...(vorig.open ? { open: vorig.open } : {}) }), replace: true });
    },
    [navigate],
  );
  const openTransactie = useCallback(
    (t: Transactie) => void navigate({ search: (vorig) => ({ ...vorig, open: t.id }) }),
    [navigate],
  );
  const sluit = useCallback(() => {
    const id = zoek.open;
    void navigate({
      search: (vorig) => {
        const { open: _open, ...rest } = vorig;
        return rest;
      },
      replace: true,
    });
    // De focus keert terug naar de regel waar je vandaan kwam.
    if (id)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] [data-rij]`)?.focus(),
      );
  }, [navigate, zoek.open]);

  // Het paneel toont de rij uit de lijst; staat die er niet in (adres gedeeld), dan halen we hem op.
  const uitLijst = zoek.open ? rijen.find((r) => r.id === zoek.open) : undefined;
  const opgehaald = useTransactie(zoek.open && !uitLijst ? zoek.open : undefined);
  const geopend = uitLijst ?? opgehaald.data;

  const gefilterd = aantalFilters(filter) > 0;

  // Indelen: één transactie via de knop in de regel, meerdere via het selectievakje en de balk onderaan.
  const indelen = useIndelen();
  const categorieen = opties.data?.categorieen;
  const [selectie, setSelectie] = useState<ReadonlySet<string>>(() => new Set());
  const anker = useRef<string | null>(null);
  const wisSelectie = useCallback(() => setSelectie(new Set()), []);
  // Een ander filter is een andere lijst: wat je eerder selecteerde staat er misschien niet meer in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: het filter is de aanleiding om de selectie te wissen, niet iets dat erin wordt gelezen
  useEffect(wisSelectie, [vraag, wisSelectie]);

  const selecteer = useCallback(
    (t: Transactie, aan: boolean, bereik: boolean) => {
      setSelectie((vorige) => {
        const volgende = new Set(vorige);
        const kiesbaar = rijen.filter((r) => r.indeelbaar).map((r) => r.id);
        const van = anker.current ? kiesbaar.indexOf(anker.current) : -1;
        const tot = kiesbaar.indexOf(t.id);
        if (bereik && van !== -1 && tot !== -1) {
          for (const id of kiesbaar.slice(Math.min(van, tot), Math.max(van, tot) + 1)) {
            if (aan) volgende.add(id);
            else volgende.delete(id);
          }
        } else if (aan) volgende.add(t.id);
        else volgende.delete(t.id);
        return volgende;
      });
      anker.current = t.id;
    },
    [rijen],
  );

  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && selectie.size > 0) wisSelectie();
    };
    addEventListener('keydown', opToets);
    return () => removeEventListener('keydown', opToets);
  }, [selectie, wisSelectie]);

  const renderCategorie = useCallback(
    (t: Transactie) =>
      t.indeelbaar && categorieen ? (
        <CategorieKnop t={t} categorieen={categorieen} onKies={(rij, c) => indelen([rij.id], c)} />
      ) : undefined,
    [categorieen, indelen],
  );

  return (
    <>
      <PageHeader
        naam="Transacties"
        sub={
          eerste
            ? `${getal.format(eerste.aantal)} ${eerste.aantal === 1 ? 'transactie' : 'transacties'}${gefilterd ? ' bij dit filter' : ''}`
            : undefined
        }
      />
      <Filterbalk filter={filter} onChange={zetFilter} opties={opties.data} />

      {eerste ? (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-small text-ink-2">
          <span>
            Binnen <Amount centen={eerste.in} opties={{ dec: false }} className="font-semibold text-ink" />
          </span>
          <span>
            Uitgegeven <Amount centen={eerste.uit} opties={{ dec: false }} className="font-semibold text-ink" />
          </span>
          {eerste.geen !== 0 ? (
            <span className="text-warn-ink">
              Nog niet ingedeeld <Amount centen={eerste.geen} opties={{ dec: false }} className="font-semibold" />
            </span>
          ) : null}
          {eerste.toekomstig > 0 ? (
            <span className="text-ink-3">
              {meervoud(eerste.toekomstig, 'transactie staat', 'transacties staan')} gepland voor later en telt nog niet
              mee
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-card border border-line bg-surface p-2 shadow-1 telefoon:p-1.5">
        {q.isPending ? (
          <LijstLaden />
        ) : q.isError ? (
          <Foutmelding
            titel="De transacties konden niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        ) : rijen.length === 0 ? (
          <LegeToestand
            icoon="search"
            titel={gefilterd ? 'Geen transacties bij dit filter' : 'Nog geen transacties'}
            tekst={
              gefilterd
                ? 'Probeer een andere periode of zoekterm, of haal een filter weg.'
                : 'Zodra er transacties binnenkomen, staan ze hier.'
            }
            actie={gefilterd ? <Button onClick={() => zetFilter({})}>Toon alle transacties</Button> : null}
          />
        ) : (
          <TransactieLijst
            rijen={rijen}
            vandaag={vandaag || (rijen[0]?.datum ?? '')}
            heeftVolgende={Boolean(q.hasNextPage)}
            bezigMetVolgende={q.isFetchingNextPage}
            laadVolgende={() => void q.fetchNextPage()}
            onOpen={openTransactie}
            selectie={selectie}
            onSelecteer={selecteer}
            renderCategorie={renderCategorie}
          />
        )}
      </div>

      <Sheet
        open={Boolean(zoek.open)}
        onOpenChange={(open) => {
          if (!open) sluit();
        }}
        titel={geopend ? `Transactie van ${bedragTekst(Math.abs(geopend.bedrag))}` : 'Transactie'}
      >
        {geopend ? (
          <TransactieDetail
            t={geopend}
            {...(renderCategorie(geopend) ? { categorie: renderCategorie(geopend) } : {})}
            {...(categorieen ? { acties: <DetailActies t={geopend} categorieen={categorieen} /> } : {})}
          />
        ) : opgehaald.isError ? (
          <Foutmelding
            titel="Deze transactie bestaat niet meer"
            tekst="Misschien is ze verwijderd of staat ze nog niet in de lijst."
          />
        ) : (
          <p role="status" className="px-6 py-10 text-small text-ink-3">
            Laden…
          </p>
        )}
      </Sheet>

      {selectie.size > 0 && categorieen ? (
        <BulkBalk
          aantal={selectie.size}
          categorieen={categorieen}
          onKies={(c) => indelen([...selectie], c, { naSucces: wisSelectie })}
          onWis={wisSelectie}
        />
      ) : null}
    </>
  );
}
