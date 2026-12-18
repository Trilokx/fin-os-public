import type { Rekeningen } from '@finos/shared';
import { useState } from 'react';
import { VerloopKaart } from '../../components/charts/VerloopKaart';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount, KeyFigure } from '../../components/ui/Amount';
import { Card, CardHeader } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { langeDatum, meervoud, tijdstipTekst } from '../../lib/format';
import { useRekeningen } from '../../lib/queries';
import { RekeningBeheer } from './RekeningBeheer';
import { RekeningRij } from './RekeningRij';

type Reeks = 'netto' | 'geld';

/**
 * Het verloop van je vermogen, met een keuze tussen nettovermogen en geld op
 * rekeningen. Het nettovermogen is alleen bekend vanaf de dag dat álle
 * rekeningen bestonden; eerder verzinnen we niets, en dat staat erbij.
 */
function VerloopBlok({ data }: { data: Rekeningen }) {
  const { netto, nettoVanaf, geld } = data.verloop;
  const [reeks, setReeks] = useState<Reeks>(netto ? 'netto' : 'geld');
  const keuze = (
    <Segmented<Reeks>
      label="Wat je ziet"
      waarde={reeks}
      onChange={setReeks}
      opties={[
        { waarde: 'netto', label: 'Nettovermogen' },
        { waarde: 'geld', label: 'Geld op rekeningen' },
      ]}
    />
  );
  const uitleg = nettoVanaf
    ? `Eerder dan ${langeDatum(nettoVanaf)} ontbreken rekeningen; die tonen we niet als nul.`
    : undefined;

  if (reeks === 'netto' && netto) {
    return (
      <VerloopKaart
        key="netto"
        id="kaart-verloop"
        titel="Nettovermogen"
        verloop={netto}
        omschrijving="Nettovermogen"
        reeksNaam="Nettovermogen"
        keuze={keuze}
        {...(uitleg ? { voet: uitleg } : {})}
        className="col-span-7 smal:col-span-12"
      />
    );
  }
  if (reeks === 'geld' && geld) {
    return (
      <VerloopKaart
        key="geld"
        id="kaart-verloop"
        titel="Geld op rekeningen"
        verloop={geld}
        omschrijving="Geld op je rekeningen"
        reeksNaam="Op je rekeningen"
        keuze={keuze}
        className="col-span-7 smal:col-span-12"
      />
    );
  }
  return (
    <Card aria-labelledby="kaart-verloop" className="col-span-7 flex flex-col smal:col-span-12">
      <CardHeader id="kaart-verloop" stijl="label" titel="Nettovermogen" acties={keuze} />
      <KeyFigure centen={data.netto} />
      <LegeToestand
        icoon="chart"
        titel="Het verloop bouwt zich nog op"
        tekst={
          nettoVanaf
            ? `Het nettovermogen is pas vanaf ${langeDatum(nettoVanaf)} voor alle rekeningen samen bekend. Elke dag komt er een punt bij. Eerder verzinnen we niets.`
            : 'Zodra er transacties zijn, zie je hier hoe je vermogen zich ontwikkelt.'
        }
      />
    </Card>
  );
}

/** Wat niet in het nettovermogen zit, met de reden; wat ontbreekt valt op. */
function NietMeeKaart({ lijst }: { lijst: Rekeningen['nietMee'] }) {
  if (lijst.length === 0) return null;
  return (
    <Card aria-labelledby="kaart-niet-mee" className="col-span-12">
      <CardHeader id="kaart-niet-mee" titel="Telt niet mee" sub="Niet in het nettovermogen hierboven, met de reden." />
      <ul className="m-0 list-none p-0">
        {lijst.map((x) => (
          <li
            key={x.naam}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 border-t border-line py-3 first:border-t-0"
          >
            <div className="min-w-0">
              <p className="m-0 flex items-center gap-1.5 text-[14px] font-[560]">
                {x.letOp ? <Icon naam="alert" maat={15} className="text-warn-ink" /> : null}
                {x.naam}
              </p>
              <p className={`m-0 mt-0.5 text-small ${x.letOp ? 'text-warn-ink' : 'text-ink-3'}`}>{x.reden}</p>
            </div>
            {x.bedrag !== null ? <Amount centen={x.bedrag} className="text-[14px] font-semibold text-ink-2" /> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Bezit, schuld en of de saldi kloppen met de bank. */
function OverzichtKaart({ data }: { data: Rekeningen }) {
  const { bankControle: b, meta } = data;
  const alle = data.groepen.flatMap((g) => g.rekeningen);
  const nietTeVergelijken = alle.filter((r) => !r.bank).length;
  const laatsteSync = meta.sync ? tijdstipTekst(meta.sync, meta.vandaag) : null;

  return (
    <Card aria-labelledby="kaart-overzicht" className="col-span-5 flex flex-col smal:col-span-12">
      <CardHeader id="kaart-overzicht" titel="Bezit en schuld" />
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-body">
        <dt className="text-ink-2">Bezit</dt>
        <dd className="m-0 text-right">
          <Amount centen={data.bezit} className="font-semibold" />
        </dd>
        <dt className="text-ink-2">Schuld</dt>
        <dd className="m-0 text-right">
          <Amount centen={-data.schuld} className="font-semibold" />
        </dd>
        <dt className="border-t border-line pt-3 font-semibold">Netto</dt>
        <dd className="m-0 border-t border-line pt-3 text-right">
          <Amount centen={data.netto} className="font-semibold" />
        </dd>
      </dl>
      <div className="mt-5 flex items-start gap-3 rounded-tile border border-line bg-surface-2 p-3.5">
        <span
          aria-hidden="true"
          className={`grid size-8 flex-none place-items-center rounded-[10px] ${b.gecontroleerd === 0 ? 'bg-hover text-ink-3' : b.wijktAf > 0 ? 'bg-warn-wash text-warn-ink' : 'bg-in-wash text-in-ink'}`}
        >
          <Icon naam={b.wijktAf > 0 ? 'alert' : b.gecontroleerd === 0 ? 'info' : 'check'} maat={17} />
        </span>
        <div className="min-w-0 text-small">
          <p className="m-0 text-[13.5px] font-[560]">
            {b.gecontroleerd === 0
              ? 'Geen saldo van de bank om mee te vergelijken'
              : b.wijktAf > 0
                ? `${meervoud(b.wijktAf, 'rekening wijkt', 'rekeningen wijken')} af van de bank`
                : `${b.klopt === b.gecontroleerd && b.gecontroleerd > 1 ? 'Alle ' : ''}${meervoud(b.klopt, 'gekoppelde rekening klopt', 'gekoppelde rekeningen kloppen')} met de bank`}
          </p>
          <p className="m-0 mt-0.5 text-ink-3">
            {laatsteSync ? `Vergeleken bij de sync van ${laatsteSync}. ` : ''}
            {nietTeVergelijken > 0
              ? `${meervoud(nietTeVergelijken, 'rekening heeft', 'rekeningen hebben')} geen banksaldo (creditcard, spaarpotten, handmatig) en kan niet worden vergeleken.`
              : ''}
          </p>
        </div>
      </div>
    </Card>
  );
}

function Laden() {
  return (
    <div className="grid grid-cols-12 gap-5" aria-busy="true">
      <span role="status" className="sr-only">
        Rekeningen laden…
      </span>
      <Card aria-hidden="true" className="col-span-7 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-36" />
        <Skelet className="mb-6 h-[54px] w-64 max-w-full" />
        <Skelet className="h-[230px] w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-5 smal:col-span-12">
        <Skelet className="mb-5 h-4 w-32" />
        <Skelet className="h-32 w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-12">
        <Skelet className="h-40 w-full" />
      </Card>
    </div>
  );
}

export function RekeningenPage() {
  const q = useRekeningen();
  const { data } = q;
  const aantal = data ? data.groepen.reduce((som, g) => som + g.rekeningen.length, 0) : 0;

  return (
    <>
      <PageHeader
        naam="Rekeningen"
        {...(data
          ? { sub: `${meervoud(aantal, 'rekening', 'rekeningen')} · wat je hebt en wat je nog moet betalen` }
          : {})}
      />
      {data ? <RekeningBeheer vandaag={data.meta.vandaag} /> : null}
      {data ? (
        <div className="grid grid-cols-12 gap-5">
          <VerloopBlok data={data} />
          <OverzichtKaart data={data} />
          {data.groepen.map((g) => (
            <Card key={g.sleutel} aria-labelledby={`groep-${g.sleutel}`} className="col-span-12">
              <CardHeader
                id={`groep-${g.sleutel}`}
                titel={g.naam}
                acties={<Amount centen={g.totaal} className="text-[15px] font-semibold" />}
              />
              <div className="-mx-2 -mb-2 flex flex-col">
                {g.rekeningen.map((r) => (
                  <RekeningRij key={r.id} r={r} sync={data.meta.sync} vandaag={data.meta.vandaag} />
                ))}
              </div>
            </Card>
          ))}
          <NietMeeKaart lijst={data.nietMee} />
        </div>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De rekeningen konden niet worden geladen"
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
