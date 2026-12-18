import type { Kasstroom, VerdelingGroep } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Grafiek } from '../../components/charts/Grafiek';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { useKleuren, weinigBeweging } from '../../components/charts/kleuren';
import { sankeyOptie } from '../../components/charts/opties';
import { aandeelTekst } from '../../components/charts/Samenstelling';
import { Icon } from '../../components/icons/Icon';
import { Amount } from '../../components/ui/Amount';
import { IconButton, LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Tooltip } from '../../components/ui/Overlays';
import { LegeToestand } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { bedragTekst } from '../../lib/format';
import { useMediaQuery, usePrivacy } from '../../lib/weergave';

/** Het datumbereik waar de cijfers over gaan, om door te klikken naar de transacties. */
export interface Bereik {
  van: string;
  tot: string;
  /** "in september 2026", "in de afgelopen 12 maanden": voor zinnen en schermlezers. */
  omschrijving: string;
}

const breedte = (deel: number, grootste: number) =>
  `${grootste > 0 ? Math.max(0, Math.min(100, (deel / grootste) * 100)) : 0}%`;

function TabelKnop({ tabel, onWissel }: { tabel: boolean; onWissel: () => void }) {
  return (
    <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
      <IconButton icoon="filter" maat="sm" label="Toon als tabel" aria-pressed={tabel} onClick={onWissel} />
    </Tooltip>
  );
}

/** Een groep met een balk; open je hem, dan zie je de categorieën, elk door te klikken naar de transacties. */
function GroepRij({
  g,
  totaal,
  grootste,
  kleur,
  bereik,
  soort,
}: {
  g: VerdelingGroep;
  totaal: number;
  grootste: number;
  kleur: string;
  bereik: Bereik;
  soort: 'in' | 'uit';
}) {
  const [open, setOpen] = useState(false);
  const id = `groep-${soort}-${g.groep.replace(/\W+/g, '-')}`;
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="grid w-full grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-2.5 text-left hover:bg-hover"
      >
        <Icon
          naam="right"
          maat={14}
          className={cx('text-ink-3 transition-transform', open && 'rotate-90')}
          aria-hidden="true"
        />
        <span className="truncate text-[13.5px] font-[560]">{g.groep}</span>
        <span className="text-right text-[13.5px]">
          <Amount centen={g.bedrag} opties={{ dec: false }} className="font-semibold" />
          <span className="ml-2 inline-block w-10 text-small text-ink-3">{aandeelTekst(g.bedrag, totaal)}</span>
        </span>
        <span aria-hidden="true" className="col-start-2 col-end-4 h-1.5 rounded-full bg-hover">
          <span
            className="block h-full rounded-full"
            style={{ width: breedte(g.bedrag, grootste), background: kleur }}
          />
        </span>
      </button>
      {open ? (
        <ul id={id} className="m-0 mb-2 ml-[30px] list-none p-0">
          {g.categorieen.map((c) => (
            <li key={c.id}>
              <Link
                to="/transacties"
                search={{ categorie: [c.id], van: bereik.van, tot: bereik.tot }}
                aria-label={`${c.naam}: ${bedragTekst(c.bedrag)} ${bereik.omschrijving}. Toon de transacties`}
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-small text-ink-2 hover:bg-hover hover:text-ink"
              >
                <span className="truncate">{c.naam}</span>
                <span className="flex-none text-right">
                  <Amount centen={c.bedrag} />
                  <span className="ml-2 inline-block w-10 text-small text-ink-3">{aandeelTekst(c.bedrag, totaal)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function VerdelingLijst({
  groepen,
  soort,
  bereik,
  kleur,
}: {
  groepen: readonly VerdelingGroep[];
  soort: 'in' | 'uit';
  bereik: Bereik;
  kleur: string;
}) {
  const totaal = groepen.reduce((s, g) => s + Math.max(g.bedrag, 0), 0);
  const grootste = Math.max(0, ...groepen.map((g) => g.bedrag));
  return (
    <ul className="-mx-2 m-0 list-none p-0">
      {groepen.map((g) => (
        <GroepRij key={g.groep} g={g} totaal={totaal} grootste={grootste} kleur={kleur} bereik={bereik} soort={soort} />
      ))}
    </ul>
  );
}

export function UitgavenKaart({ data, bereik, className }: { data: Kasstroom; bereik: Bereik; className?: string }) {
  const [tabel, setTabel] = useState(false);
  return (
    <Card aria-labelledby="kaart-uitgaven" className={cx('self-start', className)}>
      <CardHeader
        id="kaart-uitgaven"
        titel="Uitgaven per groep"
        sub="Open een groep voor de categorieën"
        acties={data.uitgaven.length > 0 ? <TabelKnop tabel={tabel} onWissel={() => setTabel((t) => !t)} /> : null}
      />
      {data.uitgaven.length === 0 ? (
        <LegeToestand icoon="bars" titel="Geen uitgaven in deze periode" />
      ) : tabel ? (
        <GrafiekTabel
          label={`Uitgaven per groep en categorie ${bereik.omschrijving}`}
          kolommen={[{ kop: 'Groep' }, { kop: 'Categorie' }, { kop: 'Bedrag', rechts: true }]}
          rijen={data.uitgaven.flatMap((g) => [
            [<b key="g">{g.groep}</b>, 'Totaal', <Amount key="b" centen={g.bedrag} className="font-semibold" />],
            ...g.categorieen.map((c) => ['', c.naam, <Amount key="b" centen={c.bedrag} />]),
          ])}
          className="max-h-[480px]"
        />
      ) : (
        <VerdelingLijst groepen={data.uitgaven} soort="uit" bereik={bereik} kleur="var(--out)" />
      )}
    </Card>
  );
}

export function InkomstenKaart({ data, bereik, className }: { data: Kasstroom; bereik: Bereik; className?: string }) {
  return (
    <Card aria-labelledby="kaart-inkomsten" className={className}>
      <CardHeader id="kaart-inkomsten" titel="Inkomsten" sub="Per groep" />
      {data.inkomsten.length === 0 ? (
        <LegeToestand icoon="incoming" titel="Geen inkomsten in deze periode" />
      ) : (
        <VerdelingLijst groepen={data.inkomsten} soort="in" bereik={bereik} kleur="var(--in)" />
      )}
    </Card>
  );
}

export function WinkelsKaart({ data, bereik, className }: { data: Kasstroom; bereik: Bereik; className?: string }) {
  const grootste = Math.max(0, ...data.winkels.map((w) => w.bedrag));
  return (
    <Card aria-labelledby="kaart-winkels" className={className}>
      <CardHeader id="kaart-winkels" titel="Grootste bestemmingen" sub="Op naam, met het aantal transacties" />
      {data.winkels.length === 0 ? (
        <LegeToestand icoon="bag" titel="Geen uitgaven in deze periode" />
      ) : (
        <ol className="-mx-2 m-0 list-none p-0">
          {data.winkels.map((w) => (
            <li key={w.naam}>
              <Link
                to="/transacties"
                search={{ q: w.naam, soort: ['uit'], van: bereik.van, tot: bereik.tot }}
                aria-label={`${w.naam}: ${bedragTekst(w.bedrag)} in ${w.aantal} ${w.aantal === 1 ? 'transactie' : 'transacties'}. Toon de transacties`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2 hover:bg-hover"
              >
                <span className="truncate text-[13.5px] font-[560]">
                  {w.naam}
                  <span className="ml-2 text-small font-normal text-ink-3">{w.aantal}×</span>
                </span>
                <Amount centen={w.bedrag} opties={{ dec: false }} className="text-[13.5px] font-semibold" />
                <span aria-hidden="true" className="col-span-2 h-1 rounded-full bg-hover">
                  <span className="block h-full rounded-full bg-out" style={{ width: breedte(w.bedrag, grootste) }} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function SankeyKaart({ data, bereik, className }: { data: Kasstroom; bereik: Bereik; className?: string }) {
  const [tabel, setTabel] = useState(false);
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const smal = useMediaQuery('(max-width: 820px)');
  const optie = useMemo(
    () => sankeyOptie({ sankey: data.sankey, k, verberg: verborgen, stil: weinigBeweging(), smal }),
    [data.sankey, k, verborgen, smal],
  );
  const naam = new Map(data.sankey.knopen.map((n) => [n.id, n.naam]));
  const hoogte = Math.max(260, Math.min(560, data.sankey.knopen.length * 26));
  return (
    <Card aria-labelledby="kaart-sankey" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-sankey"
        titel="Van inkomen naar bestemming"
        sub="Waar het geld heen ging"
        acties={
          data.sankey.stromen.length > 0 ? <TabelKnop tabel={tabel} onWissel={() => setTabel((t) => !t)} /> : null
        }
      />
      {data.sankey.stromen.length === 0 ? (
        <LegeToestand icoon="flow" titel="Niets om te tonen in deze periode" />
      ) : tabel ? (
        <GrafiekTabel
          label={`Stromen van inkomen naar bestemming ${bereik.omschrijving}`}
          kolommen={[{ kop: 'Van' }, { kop: 'Naar' }, { kop: 'Bedrag', rechts: true }]}
          rijen={data.sankey.stromen.map((s) => [
            naam.get(s.van) ?? s.van,
            naam.get(s.naar) ?? s.naar,
            <Amount key="b" centen={s.bedrag} />,
          ])}
          className="max-h-[480px]"
        />
      ) : (
        <Grafiek
          hoogte={hoogte}
          optie={optie}
          label={`Sankey van inkomen naar bestemming ${bereik.omschrijving}. De tabelweergave noemt elke stroom.`}
        />
      )}
      <p className={cx('m-0 mt-3 text-small text-ink-3', tabel && 'hidden')}>
        Groen is inkomen, oranje zijn uitgaven per groep, blauw is wat er overbleef.{' '}
        <button type="button" className={LINKKNOP} onClick={() => setTabel(true)}>
          Lees als tabel
        </button>
      </p>
    </Card>
  );
}
