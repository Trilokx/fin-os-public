import type { Kasstroom, KasstroomPer, KasstroomPeriode } from '@finos/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Grafiek } from '../../components/charts/Grafiek';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { useKleuren, weinigBeweging } from '../../components/charts/kleuren';
import { Legenda } from '../../components/charts/Legenda';
import { periodenOptie } from '../../components/charts/opties';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { IconButton, LINKKNOP, LinkKnop } from '../../components/ui/Buttons';
import { Card, CardFoot, CardHeader } from '../../components/ui/Card';
import { EenmaligNoot } from '../../components/ui/EenmaligNoot';
import { Tooltip } from '../../components/ui/Overlays';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { maandNaam, meervoud, periodeNaam } from '../../lib/format';
import { useKasstroom } from '../../lib/queries';
import { useMediaQuery, usePrivacy } from '../../lib/weergave';
import { type Bereik, InkomstenKaart, SankeyKaart, UitgavenKaart, WinkelsKaart } from './Verdeling';
import { VooruitblikKaart } from './VooruitblikKaart';
import { aantalVoor, BEREIKEN, vraagVoor } from './zoek';

const route = getRouteApi('/kasstroom');

const EENHEID: Record<KasstroomPer, [string, string]> = {
  maand: ['maand', 'maanden'],
  kwartaal: ['kwartaal', 'kwartalen'],
  jaar: ['jaar', 'jaar'],
};
const KORT: Record<KasstroomPer, string> = { maand: 'mnd', kwartaal: 'kw', jaar: 'jr' };

const spaarquoteTekst = (q: number | null) => (q === null ? '—' : `${q.toLocaleString('nl-NL')}%`);

/** Het bereik als zin: "de afgelopen 12 maanden", of de naam van de uitgelichte periode. */
function omschrijf(data: Kasstroom, periode: KasstroomPeriode | undefined): string {
  if (periode) return `in ${periodeNaam(periode.sleutel)}${periode.lopend ? ' (tot nu toe)' : ''}`;
  if (!data.van || !data.tot) return '';
  const [een, meer] = EENHEID[data.per];
  return `in ${data.perioden.length === 1 ? `${een}` : `de afgelopen ${data.perioden.length} ${meer}`} (${maandNaam(data.van)} – ${maandNaam(data.tot)})`;
}

function PeriodenKaart({
  data,
  gekozen,
  onKies,
  className,
}: {
  data: Kasstroom;
  gekozen: string | null;
  onKies: (sleutel: string | null) => void;
  className?: string;
}) {
  const [tabel, setTabel] = useState(false);
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const smal = useMediaQuery('(max-width: 820px)');
  const optie = useMemo(
    () => periodenOptie({ perioden: data.perioden, gekozen, k, verberg: verborgen, stil: weinigBeweging(), smal }),
    [data.perioden, gekozen, k, verborgen, smal],
  );
  const eerste = data.perioden[0];
  const laatste = data.perioden.at(-1);
  return (
    <Card aria-labelledby="kaart-perioden" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-perioden"
        titel="Binnen en uit"
        sub={
          tabel
            ? 'Kies een periode om haar uit te lichten'
            : 'Klik op een periode om haar uit te lichten, of kies in de tabel'
        }
        acties={
          <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
            <IconButton
              icoon="filter"
              maat="sm"
              label="Toon als tabel"
              aria-pressed={tabel}
              onClick={() => setTabel((t) => !t)}
            />
          </Tooltip>
        }
      />
      {tabel ? (
        <GrafiekTabel
          label="Binnen, uit, over en spaarquote per periode"
          kolommen={[
            { kop: 'Periode' },
            { kop: 'Binnen', rechts: true },
            { kop: 'Uit', rechts: true },
            { kop: 'Over', rechts: true },
            { kop: 'Spaarquote', rechts: true },
          ]}
          rijen={data.perioden.map((p) => [
            <button
              key="p"
              type="button"
              aria-pressed={gekozen === p.sleutel}
              onClick={() => onKies(gekozen === p.sleutel ? null : p.sleutel)}
              className={cx(LINKKNOP, gekozen === p.sleutel && 'font-semibold text-ink underline')}
            >
              {periodeNaam(p.sleutel)}
              {p.lopend ? ' (lopend)' : ''}
            </button>,
            <Amount key="in" centen={p.in} opties={{ dec: false }} />,
            <Amount key="uit" centen={p.uit} opties={{ dec: false }} />,
            <Amount key="over" centen={p.over} opties={{ dec: false, plus: true }} toon="auto" />,
            spaarquoteTekst(p.spaarquote),
          ])}
          className="max-h-[360px] flex-1"
        />
      ) : (
        <>
          <Legenda
            items={[
              { label: 'Binnen', kleur: k.in },
              { label: 'Uit', kleur: k.out },
            ]}
          />
          <Grafiek
            className="flex-1"
            hoogte={260}
            optie={optie}
            onKlik={(i) => {
              const p = data.perioden[i];
              if (p) onKies(gekozen === p.sleutel ? null : p.sleutel);
            }}
            label={`Binnen en uit per ${data.per}, ${eerste ? periodeNaam(eerste.sleutel) : ''} tot ${laatste ? periodeNaam(laatste.sleutel) : ''}`}
          />
        </>
      )}
    </Card>
  );
}

function SamenvattingKaart({
  data,
  bereik,
  periode,
  zonder,
  onWis,
  className,
}: {
  data: Kasstroom;
  bereik: Bereik;
  periode: KasstroomPeriode | undefined;
  /** Wat in het getoonde bereik (of de uitgelichte periode) nog geen categorie heeft. */
  zonder: Kasstroom['zonderCategorie'] | undefined;
  onWis: () => void;
  className?: string;
}) {
  const cijfers = periode ?? data.totaal;
  const [een, meer] = EENHEID[data.per];
  return (
    <Card aria-labelledby="kaart-samenvatting" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-samenvatting"
        titel={periode ? periodeNaam(periode.sleutel) : 'Hele bereik'}
        sub={periode ? (periode.lopend ? 'Lopend: tot en met vandaag' : 'Uitgelichte periode') : bereik.omschrijving}
        acties={
          periode ? (
            <button type="button" className={LINKKNOP} onClick={onWis}>
              Toon hele bereik
            </button>
          ) : null
        }
      />
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-body">
        <dt className="text-ink-2">Binnen</dt>
        <dd className="m-0 text-right">
          <Amount centen={cijfers.in} className="font-semibold" />
        </dd>
        <dt className="text-ink-2">Uit</dt>
        <dd className="m-0 text-right">
          <Amount centen={cijfers.uit} className="font-semibold" />
        </dd>
        <dt className="border-t border-line pt-3 font-semibold">{cijfers.over >= 0 ? 'Over' : 'Tekort'}</dt>
        <dd className="m-0 border-t border-line pt-3 text-right">
          <Amount centen={cijfers.over} opties={{ plus: true }} toon="auto" className="font-semibold" />
        </dd>
        <dt className="text-ink-2">Spaarquote</dt>
        <dd className="num m-0 text-right font-semibold">{spaarquoteTekst(cijfers.spaarquote)}</dd>
      </dl>
      {!periode && data.gemiddeld ? (
        <CardFoot>
          <span>Gemiddeld over per {een}</span>
          <b className="num font-semibold">
            <Amount
              centen={data.gemiddeld.over}
              opties={{ dec: false, plus: true }}
              toon={data.gemiddeld.over > 0 ? 'positief' : 'geen'}
            />{' '}
            <span className="font-normal text-ink-3">
              · {meervoud(data.gemiddeld.perioden, `volledige ${een}`, `volledige ${meer}`)}
            </span>
          </b>
        </CardFoot>
      ) : null}
      {!periode && data.gemiddeld ? <EenmaligNoot aantal={data.gemiddeld.eenmalig} className="mt-2" /> : null}
      {zonder && zonder.aantal > 0 ? (
        <p className="m-0 mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-small text-ink-3">
          <span>
            {meervoud(zonder.aantal, 'transactie telt', 'transacties tellen')} hier nog niet mee: geen categorie.
          </span>
          <LinkKnop to="/transacties" search={{ categorie: ['geen'], van: bereik.van, tot: bereik.tot }}>
            Indelen
          </LinkKnop>
        </p>
      ) : null}
      <div className="mt-auto pt-4">
        <LinkKnop to="/transacties" search={{ soort: ['in', 'uit'], van: bereik.van, tot: bereik.tot }}>
          Toon de transacties
        </LinkKnop>
      </div>
    </Card>
  );
}

function Laden() {
  return (
    <div className="grid grid-cols-12 gap-5" aria-busy="true">
      <span role="status" className="sr-only">
        Kasstroom laden…
      </span>
      <Card aria-hidden="true" className="col-span-8 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-36" />
        <Skelet className="h-[260px] w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-4 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-32" />
        <Skelet className="h-40 w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-12">
        <Skelet className="h-60 w-full" />
      </Card>
    </div>
  );
}

export function KasstroomPage() {
  const zoek = route.useSearch();
  const navigeer = route.useNavigate();
  const per = zoek.per ?? 'maand';
  const aantal = aantalVoor(per, zoek.aantal);
  const vraag = useMemo(() => vraagVoor(per, aantal), [per, aantal]);
  const q = useKasstroom(vraag);
  const { data } = q;
  const periode = data?.perioden.find((p) => p.sleutel === zoek.periode);
  // De verdeling van de uitgelichte periode is een eigen vraag; zonder keuze is het dezelfde als het bereik.
  const detailVraag = useMemo(
    () => (periode ? { per, van: periode.van.slice(0, 7), tot: periode.tot.slice(0, 7) } : vraag),
    [periode, per, vraag],
  );
  const detail = useKasstroom(detailVraag);
  const verdeling = periode ? detail.data : data;

  const zet = (nieuw: Partial<typeof zoek>) =>
    void navigeer({ search: (oud) => ({ ...oud, ...nieuw }), replace: true, resetScroll: false });

  const bereik: Bereik | null = data?.van
    ? periode
      ? { van: periode.van, tot: periode.tot, omschrijving: omschrijf(data, periode) }
      : { van: `${data.van}-01`, tot: data.vandaag, omschrijving: omschrijf(data, undefined) }
    : null;

  const keuzes = (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Segmented<KasstroomPer>
        label="Per"
        waarde={per}
        onChange={(p) => zet({ per: p, aantal: undefined, periode: undefined })}
        opties={[
          { waarde: 'maand', label: 'Maand' },
          { waarde: 'kwartaal', label: 'Kwartaal' },
          { waarde: 'jaar', label: 'Jaar' },
        ]}
      />
      <Segmented<string>
        label="Bereik"
        waarde={String(aantal)}
        onChange={(a) => zet({ aantal: Number(a), periode: undefined })}
        opties={BEREIKEN[per].map((n) => ({
          waarde: String(n),
          label: `${n} ${KORT[per]}`,
          aria: meervoud(n, EENHEID[per][0], EENHEID[per][1]),
        }))}
      />
      {q.isFetching && data ? <span className="text-small text-ink-3">Bijwerken…</span> : null}
    </div>
  );

  return (
    <>
      <PageHeader naam="Kasstroom" sub="Kom je rond? Wat er binnenkwam, wat eruit ging en waarheen." />
      {keuzes}
      {data && bereik ? (
        <div className="grid grid-cols-12 gap-5">
          <PeriodenKaart
            data={data}
            gekozen={periode?.sleutel ?? null}
            onKies={(s) => zet({ periode: s ?? undefined })}
            className="col-span-8 smal:col-span-12"
          />
          <SamenvattingKaart
            data={data}
            bereik={bereik}
            periode={periode}
            zonder={verdeling?.zonderCategorie}
            onWis={() => zet({ periode: undefined })}
            className="col-span-4 smal:col-span-12"
          />
          <VooruitblikKaart className="col-span-12" />
          <h2 className="col-span-12 m-0 mt-3 text-h2 font-semibold tracking-[-0.012em]">
            Verdeling {bereik.omschrijving}
          </h2>
          {verdeling ? (
            <>
              <SankeyKaart data={verdeling} bereik={bereik} className="col-span-12" />
              <UitgavenKaart data={verdeling} bereik={bereik} className="col-span-7 smal:col-span-12" />
              <div className="col-span-5 flex flex-col gap-5 smal:col-span-12">
                <InkomstenKaart data={verdeling} bereik={bereik} />
                <WinkelsKaart data={verdeling} bereik={bereik} />
              </div>
            </>
          ) : detail.isError ? (
            <Card aria-label="Fout" className="col-span-12">
              <Foutmelding tekst={detail.error.message} opnieuw={() => void detail.refetch()} />
            </Card>
          ) : (
            <Card aria-hidden="true" className="col-span-12">
              <Skelet className="h-60 w-full" />
            </Card>
          )}
        </div>
      ) : data ? (
        <Card aria-labelledby="kasstroom-leeg">
          <h2 id="kasstroom-leeg" className="sr-only">
            Kasstroom
          </h2>
          <LegeToestand
            icoon="flow"
            titel="Nog geen transacties om te tonen"
            tekst="Zodra er inkomsten of uitgaven met een categorie zijn, zie je hier per periode wat er binnenkwam en wat eruit ging."
            actie={
              <Link to="/transacties" className={LINKKNOP}>
                Naar transacties
              </Link>
            }
          />
        </Card>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De kasstroom kon niet worden geladen"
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
