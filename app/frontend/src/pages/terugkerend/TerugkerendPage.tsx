import type { Reeks, Ritme, Terugkerend } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Avatar } from '../../components/ui/Avatar';
import { LINKKNOP, Pill } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Tooltip } from '../../components/ui/Overlays';
import { Segmented } from '../../components/ui/Segmented';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { zetSchemaInActual, zetTerugkerendStatus } from '../../lib/api';
import { cx } from '../../lib/cx';
import { bedragTekst, dagKop, euro, korteDatum, meervoud } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';
import { SLEUTELS, useTerugkerend } from '../../lib/queries';

const RITME: Record<Ritme, string> = {
  week: 'elke week',
  maand: 'elke maand',
  kwartaal: 'elk kwartaal',
  jaar: 'elk jaar',
};

/** "elke maand rond de 27e", "elke week". */
export function ritmeTekst(r: Pick<Reeks, 'ritme' | 'dag'>): string {
  return r.dag === null || r.ritme === 'week' ? RITME[r.ritme] : `${RITME[r.ritme]} rond de ${r.dag}e`;
}

function useStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: zetTerugkerendStatus,
    onSuccess: (t, invoer) => {
      client.setQueryData(SLEUTELS.terugkerend, t);
      if (invoer.status === 'genegeerd') toon('Genegeerd: telt niet meer mee in de totalen en komende betalingen.');
    },
    onError: (fout) => toon(`Opslaan mislukt. ${fout.message}`),
  });
}

/** Een bevestigde reeks als terugkerende post in Actual, met een melding om het ongedaan te maken. */
function useInActual() {
  const client = useQueryClient();
  const terug = useTerugdraaien();
  return useMutation({
    mutationFn: zetSchemaInActual,
    onSuccess: (u) => {
      toon(`"${u.naam}" staat nu als terugkerende post in Actual. Die boekt zelf niets.`, {
        actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(u.groep) },
      });
    },
    onError: (fout) => toon(`In Actual zetten mislukt. ${fout.message}`),
    onSettled: () => client.invalidateQueries({ queryKey: SLEUTELS.terugkerend }),
  });
}

function ReeksRegel({ r }: { r: Reeks }) {
  const status = useStatus();
  const inActual = useInActual();
  const bedrag = r.vast
    ? euro(r.bedrag)
    : `${euro(r.bedragMin, { dec: false })} – ${euro(r.bedragMax, { dec: false })}`;
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-line py-3 first:border-t-0">
      <Avatar naam={r.naam} logo={r.logo} categorie={r.categorie} />
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-[560]">
          <Link to="/transacties" search={{ q: r.naam }} className="truncate hover:underline">
            {r.naam}
          </Link>
          {r.abonnement ? <Pill>Abonnement</Pill> : null}
          {r.sparen ? <Pill>Sparen</Pill> : null}
          {r.status === 'gemist' ? <Pill toon="let-op">Verwacht, niet gezien</Pill> : null}
          {r.gebruiker === null ? <Pill toon="let-op">Nieuw herkend</Pill> : null}
          {r.schema ? <Pill>In Actual</Pill> : null}
        </p>
        <p className="m-0 mt-0.5 text-small text-ink-3">
          {ritmeTekst(r)} · volgende {korteDatum(r.volgende)}
          {r.categorie ? ` · ${r.categorie}` : ''} · {r.rekening}
        </p>
        {r.prijsstijging ? (
          <p className="m-0 mt-0.5 flex items-center gap-1 text-small text-warn-ink">
            <Icon naam="alert" maat={13} />
            Duurder sinds {korteDatum(r.prijsstijging.datum)}: van {euro(r.prijsstijging.van)} naar{' '}
            {euro(r.prijsstijging.naar)}
          </p>
        ) : null}
        {r.gebruiker === 'bevestigd' && !r.schema && r.betalerId ? (
          <button
            type="button"
            className={`${LINKKNOP} mt-1`}
            aria-label={`Zet ${r.naam} in Actual`}
            disabled={inActual.isPending}
            onClick={() => inActual.mutate(r.sleutel)}
          >
            {inActual.isPending ? 'Bezig…' : 'Zet in Actual als terugkerende post'}
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <div className="text-right">
          <span className={cx('num block text-[14px] font-semibold', r.richting === 'in' && 'text-in-ink')}>
            {r.richting === 'in' ? '+' : ''}
            {bedrag}
          </span>
          {r.ritme !== 'maand' ? (
            <span className="text-micro text-ink-3">{euro(r.perMaand, { dec: false })} per maand</span>
          ) : null}
        </div>
        {r.gebruiker !== 'bevestigd' ? (
          <Tooltip label="Bevestig">
            <button
              type="button"
              aria-label={`Bevestig ${r.naam}`}
              disabled={status.isPending}
              onClick={() => status.mutate({ sleutel: r.sleutel, status: 'bevestigd' })}
              className="grid size-9 place-items-center rounded-xl text-ink-3 hover:bg-hover hover:text-in-ink"
            >
              <Icon naam="check" maat={16} />
            </button>
          </Tooltip>
        ) : null}
        <Tooltip label="Negeer">
          <button
            type="button"
            aria-label={`Negeer ${r.naam}`}
            disabled={status.isPending}
            onClick={() => status.mutate({ sleutel: r.sleutel, status: 'genegeerd' })}
            className="grid size-9 place-items-center rounded-xl text-ink-3 hover:bg-hover hover:text-ink"
          >
            <Icon naam="x" maat={16} />
          </button>
        </Tooltip>
      </div>
    </li>
  );
}

function Totalen({ t }: { t: Terugkerend }) {
  const tegels = [
    { label: 'Vaste uitgaven per maand', centen: t.totalen.uitPerMaand },
    { label: 'Waarvan abonnementen', centen: t.totalen.abonnementenPerMaand },
    { label: 'Vast opzij per maand', centen: t.totalen.sparenPerMaand },
    { label: 'Vaste inkomsten per maand', centen: t.totalen.inPerMaand },
  ];
  return (
    <Card aria-labelledby="kaart-totalen" className="col-span-12">
      <CardHeader
        id="kaart-totalen"
        titel="Per maand"
        sub="Herkend uit je transacties: dezelfde incassant, of dezelfde naam met een regelmatig ritme. Bevestig wat klopt, negeer wat geen vaste last is. Een bevestigde reeks kun je als terugkerende post in Actual zetten."
      />
      <dl className="m-0 grid grid-cols-4 gap-4 smal:grid-cols-2 telefoon:grid-cols-1">
        {tegels.map((x) => (
          <div key={x.label} className="rounded-tile border border-line bg-surface-2 p-3.5">
            <dt className="text-small text-ink-3">{x.label}</dt>
            <dd className="m-0 mt-1">
              <Amount centen={x.centen} opties={{ dec: false }} className="text-[20px] font-semibold" />
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function plusDagen(iso: string, n: number): string {
  const [j, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(j, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Wat er de komende dagen verwacht wordt, per dag. */
export function KomendLijst({ t, dagen = 30, max }: { t: Terugkerend; dagen?: number; max?: number }) {
  const grens = plusDagen(t.vandaag, dagen);
  const lijst = t.komend.filter((k) => k.datum <= grens).slice(0, max);
  if (lijst.length === 0) {
    return <p className="m-0 text-small text-ink-3">Niets verwacht in de komende {dagen} dagen.</p>;
  }
  return (
    <ul className="m-0 list-none p-0">
      {lijst.map((k) => (
        <li
          key={`${k.sleutel}-${k.datum}`}
          className="grid grid-cols-[92px_28px_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-line py-2.5 first:border-t-0 telefoon:grid-cols-[28px_minmax(0,1fr)_auto] telefoon:gap-y-1"
        >
          <span className="text-small leading-snug text-ink-3 telefoon:col-span-3">{dagKop(k.datum, t.vandaag)}</span>
          <Avatar naam={k.naam} logo={k.logo} categorie={k.categorie} maat="sm" />
          <span className="min-w-0 truncate text-[13.5px] font-[540]">
            {k.naam}
            {k.gemist ? <span className="ml-2 text-small font-normal text-warn-ink">nog niet gezien</span> : null}
          </span>
          <Amount centen={k.bedrag} opties={{ dec: false, plus: k.bedrag > 0 }} toon="auto" />
        </li>
      ))}
    </ul>
  );
}

type Filter = 'alles' | 'vast' | 'abonnementen' | 'inkomsten';

export function TerugkerendPage() {
  const q = useTerugkerend();
  const status = useStatus();
  const [filter, setFilter] = useState<Filter>('alles');
  const [genegeerdOpen, setGenegeerdOpen] = useState(false);
  const t = q.data;
  const lijst =
    t?.reeksen.filter((r) =>
      filter === 'abonnementen'
        ? r.abonnement
        : filter === 'inkomsten'
          ? r.richting === 'in'
          : filter === 'vast'
            ? r.richting === 'uit' && !r.abonnement && !r.sparen
            : true,
    ) ?? [];

  return (
    <>
      <PageHeader naam="Terugkerend" sub="Wat komt er elke maand terug, en wat staat er de komende weken aan?" />
      {t ? (
        <div className="grid grid-cols-12 gap-5">
          <Totalen t={t} />
          <Card aria-labelledby="kaart-komend" className="col-span-5 self-start smal:col-span-12">
            <CardHeader
              id="kaart-komend"
              titel="Komende 30 dagen"
              sub={`${meervoud(t.komend.length, 'betaling', 'betalingen')} verwacht`}
            />
            <KomendLijst t={t} />
          </Card>
          <Card aria-labelledby="kaart-reeksen" className="col-span-7 smal:col-span-12">
            <CardHeader
              id="kaart-reeksen"
              titel="Vaste lasten en inkomsten"
              acties={
                <Segmented<Filter>
                  label="Toon"
                  waarde={filter}
                  onChange={setFilter}
                  opties={[
                    { waarde: 'alles', label: 'Alles' },
                    { waarde: 'vast', label: 'Vaste lasten' },
                    { waarde: 'abonnementen', label: 'Abonnementen' },
                    { waarde: 'inkomsten', label: 'Inkomsten' },
                  ]}
                />
              }
            />
            {lijst.length === 0 ? (
              <LegeToestand
                icoon="repeat"
                titel="Niets herkend"
                tekst="Zodra iets een paar keer in hetzelfde ritme terugkomt, staat het hier."
              />
            ) : (
              <ul className="m-0 list-none p-0">
                {lijst.map((r) => (
                  <ReeksRegel key={r.sleutel} r={r} />
                ))}
              </ul>
            )}
            {t.schemasZonderReeks.length > 0 ? (
              <p className="m-0 mt-4 border-t border-line pt-3 text-small text-ink-3">
                In Actual zonder herkende reeks: {t.schemasZonderReeks.map((s) => s.naam).join(', ')}.
              </p>
            ) : null}
            {t.genegeerd.length > 0 ? (
              <div className="mt-4 border-t border-line pt-3">
                <button
                  type="button"
                  className={LINKKNOP}
                  aria-expanded={genegeerdOpen}
                  onClick={() => setGenegeerdOpen((o) => !o)}
                >
                  {meervoud(t.genegeerd.length, 'genegeerde reeks', 'genegeerde reeksen')}
                </button>
                {genegeerdOpen ? (
                  <ul className="m-0 mt-2 list-none p-0">
                    {t.genegeerd.map((r) => (
                      <li
                        key={r.sleutel}
                        className="flex items-center justify-between gap-3 py-1.5 text-small text-ink-3"
                      >
                        <span className="truncate">
                          {r.naam} · {ritmeTekst(r)} · {bedragTekst(r.bedrag)}
                        </span>
                        <button
                          type="button"
                          className={LINKKNOP}
                          disabled={status.isPending}
                          onClick={() => status.mutate({ sleutel: r.sleutel, status: null })}
                        >
                          Toch tonen
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </Card>
        </div>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Terugkerend kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-5" aria-busy="true">
          <span role="status" className="sr-only">
            Terugkerend laden…
          </span>
          <Card aria-hidden="true" className="col-span-12">
            <Skelet className="h-24 w-full" />
          </Card>
          <Card aria-hidden="true" className="col-span-12">
            <Skelet className="h-72 w-full" />
          </Card>
        </div>
      )}
    </>
  );
}
