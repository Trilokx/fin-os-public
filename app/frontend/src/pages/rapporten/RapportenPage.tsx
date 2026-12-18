import type { Opties, Rapport, RapportVraag, RapportWeergaveSoort } from '@finos/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { Grafiek } from '../../components/charts/Grafiek';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { useKleuren, weinigBeweging } from '../../components/charts/kleuren';
import { Legenda } from '../../components/charts/Legenda';
import { donutOptie, rapportOptie, reeksKleur, sankeyOptie } from '../../components/charts/opties';
import { aandeelTekst } from '../../components/charts/Samenstelling';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Tooltip } from '../../components/ui/Overlays';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { rapportCsvAdres } from '../../lib/api';
import { cx } from '../../lib/cx';
import { bedragTekst, langeDatum, meervoud, vakNaam } from '../../lib/format';
import { useOpties, useRapport } from '../../lib/queries';
import { useMediaQuery, usePrivacy } from '../../lib/weergave';
import { GROEPEER_LABEL, RapportFilters, SOORT_LABEL } from './RapportFilters';
import { Weergaven } from './Weergaven';
import { type RapportZoek, vraagVan, WEERGAVE_LABEL, WEERGAVEN, weergaveVoor, zoekVan } from './zoek';

const route = getRouteApi('/rapporten');

const TOTAAL_LABEL: Record<Rapport['soort'], string> = {
  uitgaven: 'Uitgegeven',
  inkomsten: 'Ontvangen',
  kasstroom: 'Over',
  vermogen: 'Nettovermogen op de einddatum',
};

type Zoek = Partial<Record<string, unknown>>;

/** Waar een rij van het rapport naartoe doorklikt: precies de transacties achter dat bedrag. */
function doelVan(r: Rapport, rij: Rapport['rijen'][number], vraag: RapportVraag, opties: Opties | undefined) {
  if (r.soort === 'vermogen') return { to: '/rekeningen/$id' as const, params: { id: rij.id } };
  const zoek: Zoek = { van: r.van, tot: r.tot };
  if (vraag.rekening?.length) zoek.rekening = vraag.rekening;
  if (vraag.categorie?.length) zoek.categorie = vraag.categorie;
  if (vraag.winkel?.length === 1) zoek.q = vraag.winkel[0];
  if (r.soort === 'kasstroom') {
    zoek.soort = [rij.id === 'in' ? 'in' : 'uit'];
    return { to: '/transacties' as const, search: zoek };
  }
  zoek.soort = [r.soort === 'inkomsten' ? 'in' : 'uit'];
  if (r.groepeer === 'categorie') zoek.categorie = [rij.id];
  if (r.groepeer === 'rekening') zoek.rekening = [rij.id];
  if (r.groepeer === 'winkel') zoek.q = rij.naam;
  if (r.groepeer === 'groep') {
    const ids = (opties?.categorieen ?? []).filter((c) => c.groep === rij.naam).map((c) => c.id);
    if (ids.length > 0) zoek.categorie = ids;
  }
  return { to: '/transacties' as const, search: zoek };
}

function GrafiekKaart({
  rapport,
  weergave,
  onWeergave,
  className,
}: {
  rapport: Rapport;
  weergave: RapportWeergaveSoort;
  onWeergave: (w: RapportWeergaveSoort) => void;
  className?: string;
}) {
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const smal = useMediaQuery('(max-width: 820px)');
  const stil = weinigBeweging();
  const optie = useMemo(() => {
    if (weergave === 'donut') return donutOptie({ rijen: rapport.rijen, k, verberg: verborgen, stil });
    if (weergave === 'sankey' && rapport.sankey)
      return sankeyOptie({ sankey: rapport.sankey, k, verberg: verborgen, stil, smal });
    const grafiek = weergave === 'lijn' ? 'lijn' : weergave === 'staaf' ? 'staaf' : 'gestapeld';
    return rapportOptie({ rapport, grafiek, k, verberg: verborgen, stil, smal });
  }, [rapport, weergave, k, verborgen, stil, smal]);

  const opVakken = weergave !== 'donut' && weergave !== 'sankey' && weergave !== 'tabel';
  const legenda =
    opVakken && rapport.reeksen.length > 1
      ? rapport.reeksen.map((r, i) => ({ label: r.naam, kleur: reeksKleur(k, r.rol, i) }))
      : [];
  const titel = `${SOORT_LABEL[rapport.soort]}${rapport.soort === 'uitgaven' || rapport.soort === 'inkomsten' ? ` per ${GROEPEER_LABEL[rapport.groepeer].toLowerCase()}` : ''}`;
  const beschrijving = `${titel}, ${langeDatum(rapport.van)} tot en met ${langeDatum(rapport.tot)}`;

  return (
    <Card aria-labelledby="kaart-rapport" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-rapport"
        titel={titel}
        sub={`${langeDatum(rapport.van)} – ${langeDatum(rapport.tot)}`}
        acties={
          <Segmented<RapportWeergaveSoort>
            label="Weergave"
            waarde={weergave}
            onChange={onWeergave}
            opties={WEERGAVEN[rapport.soort].map((w) => ({ waarde: w, label: WEERGAVE_LABEL[w] }))}
          />
        }
      />
      {rapport.vakken.length === 0 ? (
        <LegeToestand
          icoon="chart"
          titel="Geen gegevens in deze periode"
          tekst="Kies een andere periode, of haal een filter weg."
        />
      ) : weergave === 'tabel' ? (
        <GrafiekTabel
          label={beschrijving}
          kolommen={[{ kop: 'Periode' }, ...rapport.reeksen.map((r) => ({ kop: r.naam, rechts: true }))]}
          rijen={rapport.vakken.map((v, i) => [
            `${vakNaam(v.sleutel)}${v.lopend ? ' (lopend)' : ''}`,
            ...rapport.reeksen.map((r) => {
              const w = r.waarden[i];
              return w === null || w === undefined ? (
                <span key={r.id} className="text-ink-3">
                  onbekend
                </span>
              ) : (
                <Amount key={r.id} centen={w} />
              );
            }),
          ])}
          className="max-h-[440px] flex-1"
        />
      ) : weergave === 'sankey' && rapport.sankey?.stromen.length === 0 ? (
        <LegeToestand icoon="flow" titel="Niets om te tonen in deze periode" />
      ) : (
        <>
          {legenda.length > 0 ? <Legenda items={legenda} /> : null}
          <Grafiek
            className="flex-1"
            hoogte={weergave === 'donut' ? 300 : weergave === 'sankey' ? 380 : 300}
            optie={optie}
            label={`${beschrijving}. De tabelweergave en de lijst ernaast noemen alle bedragen.`}
          />
        </>
      )}
      {rapport.opmerking ? <p className="m-0 mt-3 text-small text-ink-3">{rapport.opmerking}</p> : null}
    </Card>
  );
}

function RijenKaart({
  rapport,
  vraag,
  opties,
  onWinkel,
  className,
}: {
  rapport: Rapport;
  vraag: RapportVraag;
  opties: Opties | undefined;
  onWinkel: (naam: string) => void;
  className?: string;
}) {
  const k = useKleuren();
  const verdeling = rapport.soort === 'uitgaven' || rapport.soort === 'inkomsten';
  const positief = rapport.rijen.reduce((s, r) => s + Math.max(r.bedrag, 0), 0);
  return (
    <Card aria-labelledby="kaart-rijen" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-rijen"
        titel={TOTAAL_LABEL[rapport.soort]}
        sub={meervoud(rapport.aantal, 'transactie', 'transacties')}
      />
      {rapport.totaal === null ? (
        <p className="m-0 text-body text-ink-3">Onbekend: niet alle rekeningen bestonden al.</p>
      ) : (
        <Amount
          centen={rapport.totaal}
          opties={rapport.soort === 'kasstroom' ? { plus: true } : {}}
          toon={rapport.soort === 'kasstroom' ? 'auto' : 'geen'}
          className="block text-[30px] leading-none font-semibold tracking-[-0.03em]"
        />
      )}
      {rapport.zonderCategorie.aantal > 0 ? (
        <p className="m-0 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-tile border border-line bg-surface-2 p-3 text-small text-ink-3">
          <span>
            {meervoud(rapport.zonderCategorie.aantal, 'transactie telt', 'transacties tellen')} niet mee: geen
            categorie.
          </span>
          <LinkKnop to="/transacties" search={{ categorie: ['geen'], van: rapport.van, tot: rapport.tot }}>
            Indelen
          </LinkKnop>
        </p>
      ) : null}
      {rapport.rijen.length > 0 ? (
        <ul className="-mx-2 m-0 mt-4 list-none p-0">
          {rapport.rijen.map((rij, i) => {
            const doel = doelVan(rapport, rij, vraag, opties);
            const kleur = verdeling
              ? i < 7
                ? (k.reeks[i] ?? k.n3)
                : k.n3
              : rapport.soort === 'kasstroom'
                ? rij.id === 'in'
                  ? k.in
                  : k.out
                : null;
            return (
              <li key={rij.id} className="flex items-center gap-1">
                <Link
                  {...doel}
                  aria-label={`${rij.naam}: ${bedragTekst(rij.bedrag)}${verdeling ? `, ${aandeelTekst(rij.bedrag, positief)}` : ''}. ${rapport.soort === 'vermogen' ? 'Open de rekening' : 'Toon de transacties'}`}
                  className="grid min-w-0 flex-1 grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-2 py-2 hover:bg-hover"
                >
                  <i
                    aria-hidden="true"
                    className="block size-2.5 rounded-[3px]"
                    style={{ background: kleur ?? 'transparent' }}
                  />
                  <span className="truncate text-[13.5px] font-[560]">
                    {rij.naam}
                    <span className="ml-2 text-small font-normal text-ink-3">{rij.aantal}×</span>
                  </span>
                  <span className="text-right text-[13.5px]">
                    <Amount centen={rij.bedrag} opties={{ dec: false }} className="font-semibold" />
                    {verdeling ? (
                      <span className="ml-2 inline-block w-9 text-small text-ink-3">
                        {aandeelTekst(rij.bedrag, positief)}
                      </span>
                    ) : null}
                  </span>
                </Link>
                {rapport.groepeer === 'winkel' && verdeling ? (
                  <Tooltip label={`Alleen ${rij.naam}`}>
                    <button
                      type="button"
                      aria-label={`Toon alleen ${rij.naam}`}
                      onClick={() => onWinkel(rij.naam)}
                      className="grid size-8 flex-none place-items-center rounded-lg text-ink-3 hover:bg-hover hover:text-ink"
                    >
                      <Icon naam="filter" maat={14} />
                    </button>
                  </Tooltip>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

function Laden() {
  return (
    <div className="grid grid-cols-12 gap-5" aria-busy="true">
      <span role="status" className="sr-only">
        Rapport laden…
      </span>
      <Card aria-hidden="true" className="col-span-8 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-40" />
        <Skelet className="h-[300px] w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-4 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-32" />
        <Skelet className="h-60 w-full" />
      </Card>
    </div>
  );
}

export function RapportenPage() {
  const zoek = route.useSearch();
  const navigeer = route.useNavigate();
  const vraag = useMemo(() => vraagVan(zoek), [zoek]);
  const q = useRapport(vraag);
  const opties = useOpties().data;
  const { data } = q;
  const weergave = weergaveVoor(vraag.soort ?? 'uitgaven', zoek.weergave);

  const zet = (nieuw: Partial<RapportZoek>) =>
    void navigeer({ search: (oud) => ({ ...oud, ...nieuw }), replace: true, resetScroll: false });

  return (
    <>
      <PageHeader naam="Rapporten" sub="Waar ging het heen? Kies wat, over welke periode en hoe je het wilt zien." />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <RapportFilters zoek={zoek} opties={opties} onChange={zet} />
        <div className="mb-5 flex items-center gap-2 self-end">
          <Weergaven vraag={vraag} onKies={(w) => void navigeer({ search: zoekVan(w.vraag), replace: false })} />
          <a
            href={rapportCsvAdres(vraag)}
            download
            aria-label="CSV downloaden"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 text-[13px] font-[540] text-ink-2 hover:border-ink-3"
          >
            <Icon naam="download" maat={15} />
            CSV
          </a>
        </div>
      </div>
      {data ? (
        <div className={cx('grid grid-cols-12 gap-5 transition-opacity', q.isPlaceholderData && 'opacity-70')}>
          <GrafiekKaart
            rapport={data}
            weergave={weergave}
            onWeergave={(w) => zet({ weergave: w })}
            className="col-span-8 smal:col-span-12"
          />
          <RijenKaart
            rapport={data}
            vraag={vraag}
            opties={opties}
            onWinkel={(naam) => zet({ winkel: [naam] })}
            className="col-span-4 smal:col-span-12"
          />
        </div>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Het rapport kon niet worden gemaakt"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Laden />
      )}
    </>
  );
}
