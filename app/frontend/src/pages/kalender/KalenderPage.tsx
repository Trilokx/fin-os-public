import type { Kalender } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, IconButton } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { dagEnDatum, euro, hoofdletter, korteDatum, maandNaam } from '../../lib/format';
import { useKalender } from '../../lib/queries';

const WEEKDAGEN = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
type Dag = Kalender['dagen'][number];

/** Maandag = 0 … zondag = 6. */
const weekdag = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;

function Verwacht({ d, max }: { d: Dag; max: number }) {
  if (d.verwacht.length === 0) return null;
  return (
    <ul className="m-0 mt-1 list-none p-0">
      {d.verwacht.slice(0, max).map((v) => (
        <li key={`${v.naam}-${v.bedrag}`} className="truncate text-[11px] text-ink-3">
          ≈ {v.naam} {euro(v.bedrag, { dec: false, plus: v.bedrag > 0 })}
        </li>
      ))}
      {d.verwacht.length > max ? <li className="text-[11px] text-ink-3">+{d.verwacht.length - max}</li> : null}
    </ul>
  );
}

function DagCel({ d, vandaag }: { d: Dag; vandaag: string }) {
  const nummer = Number(d.datum.slice(8, 10));
  const krap = d.saldo !== null && d.saldo < 0;
  const inhoud = (
    <>
      <div className="flex items-baseline justify-between">
        <span className={cx('text-small font-semibold', d.datum === vandaag ? 'text-ink' : 'text-ink-2')}>
          {nummer}
        </span>
        {d.saldo !== null ? (
          <span className={cx('num text-[11px]', krap ? 'font-semibold text-out-ink' : 'text-ink-3')}>
            {d.geschat ? '≈ ' : ''}
            {euro(d.saldo, { dec: false })}
          </span>
        ) : null}
      </div>
      {d.uit > 0 ? (
        <div className="num mt-1 text-[12.5px] font-[560] text-out-ink">−{euro(d.uit, { dec: false })}</div>
      ) : null}
      {d.in > 0 ? <div className="num text-[12.5px] font-[560] text-in-ink">+{euro(d.in, { dec: false })}</div> : null}
      <Verwacht d={d} max={2} />
    </>
  );
  const klasse = cx(
    'block min-h-[92px] rounded-xl border p-2 text-left',
    d.datum === vandaag ? 'border-ink' : 'border-line',
    d.geschat ? 'border-dashed bg-transparent' : 'bg-surface-2',
  );
  const label = `${dagEnDatum(d.datum)}: ${d.uit > 0 ? `${euro(d.uit)} uitgegeven, ` : ''}${d.in > 0 ? `${euro(d.in)} binnen, ` : ''}${
    d.saldo === null ? '' : `saldo ${d.geschat ? 'verwacht ' : ''}${euro(d.saldo)}`
  }${d.verwacht.length > 0 ? `, verwacht: ${d.verwacht.map((v) => v.naam).join(', ')}` : ''}`;
  if (d.geschat || d.aantal === 0) {
    return (
      <section className={klasse} aria-label={label}>
        {inhoud}
      </section>
    );
  }
  return (
    <Link
      to="/transacties"
      search={{ van: d.datum, tot: d.datum }}
      aria-label={`${label}. Toon de transacties`}
      className={cx(klasse, 'transition-colors hover:bg-hover')}
    >
      {inhoud}
    </Link>
  );
}

/** Op een telefoon: alleen de dagen waarop iets gebeurde of verwacht wordt, als lijst. */
function DagLijst({ k }: { k: Kalender }) {
  const dagen = k.dagen.filter((d) => d.uit > 0 || d.in > 0 || d.verwacht.length > 0);
  return (
    <ul aria-label="Dagen" className="m-0 hidden list-none p-0 telefoon:block">
      {dagen.map((d) => (
        <li key={d.datum} className="border-t border-line py-2.5 first:border-t-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13.5px] font-[560]">
              {hoofdletter(dagEnDatum(d.datum))}
              {d.geschat ? <span className="ml-2 text-small font-normal text-ink-3">verwacht</span> : null}
            </span>
            <span className="num text-[13.5px]">
              {d.uit > 0 ? <span className="text-out-ink">−{euro(d.uit, { dec: false })} </span> : null}
              {d.in > 0 ? <span className="text-in-ink">+{euro(d.in, { dec: false })}</span> : null}
            </span>
          </div>
          <Verwacht d={d} max={4} />
          {d.saldo !== null ? (
            <p className="m-0 mt-0.5 text-small text-ink-3">
              Saldo {d.geschat ? 'verwacht ' : ''}
              {euro(d.saldo, { dec: false })}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Per dag van een maand: wat er binnenkwam en uitging en het saldo van je
 * betaalrekeningen; na vandaag de verwachting (vaste posten op hun datum en je
 * gewone uitgaven gelijk verdeeld). Zo zie je wanneer het krap wordt.
 */
export function KalenderPage() {
  const [maand, setMaand] = useState<string | undefined>(undefined);
  const q = useKalender(maand);
  const k = q.data;
  const leeg = k ? weekdag(k.dagen[0]?.datum ?? `${k.maand}-01`) : 0;
  return (
    <>
      <PageHeader
        naam="Kalender"
        sub="Per dag wat er binnenkwam en uitging, en waar je saldo naartoe gaat. Na vandaag een verwachting."
      />
      {k ? (
        <Card aria-labelledby="kaart-kalender">
          <CardHeader
            id="kaart-kalender"
            titel={hoofdletter(maandNaam(k.maand))}
            sub={`Binnen ${euro(k.totaal.in, { dec: false })} · uit ${euro(k.totaal.uit, { dec: false })}${
              k.laagste
                ? ` · laagste stand ${k.laagste.geschat ? 'verwacht ' : ''}${euro(k.laagste.saldo, { dec: false })} op ${korteDatum(k.laagste.datum)}`
                : ''
            }`}
            acties={
              <span className="flex items-center gap-1">
                <IconButton
                  icoon="left"
                  maat="sm"
                  label="Vorige maand"
                  disabled={!k.vorige}
                  onClick={() => k.vorige && setMaand(k.vorige)}
                />
                <Button onClick={() => setMaand(undefined)} disabled={maand === undefined}>
                  Deze maand
                </Button>
                <IconButton
                  icoon="right"
                  maat="sm"
                  label="Volgende maand"
                  disabled={!k.volgende}
                  onClick={() => k.volgende && setMaand(k.volgende)}
                />
              </span>
            }
          />
          {k.laagste && k.laagste.saldo < 0 ? (
            <p role="alert" className="m-0 mb-3 flex items-center gap-2 text-small text-out-ink">
              <Icon naam="alert" maat={15} />
              Je betaalrekeningen komen {k.laagste.geschat ? 'naar verwachting ' : ''}onder nul op{' '}
              {korteDatum(k.laagste.datum)}: <Amount centen={k.laagste.saldo} opties={{ dec: false }} />.
            </p>
          ) : null}
          <div className="telefoon:hidden">
            <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-micro font-semibold tracking-[0.05em] text-ink-3 uppercase">
              {WEEKDAGEN.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: leeg }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lege vakjes vóór de eerste dag hebben geen eigen identiteit
                <span key={i} aria-hidden="true" />
              ))}
              {k.dagen.map((d) => (
                <DagCel key={d.datum} d={d} vandaag={k.vandaag} />
              ))}
            </div>
          </div>
          <DagLijst k={k} />
          <p className="m-0 mt-4 border-t border-line pt-3 text-small text-ink-3">
            Het saldo is dat van je betaalrekeningen aan het eind van de dag. Met ≈ en een stippellijn: verwacht, op
            basis van je vaste posten (Terugkerend) en een gewone maand.
          </p>
        </Card>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De kalender kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Card aria-busy="true">
          <span role="status" className="sr-only">
            Kalender laden…
          </span>
          <Skelet className="h-96 w-full" />
        </Card>
      )}
    </>
  );
}
