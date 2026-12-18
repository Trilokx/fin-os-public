import type { Inzicht, InzichtPeriode, InzichtPost, InzichtSignaal } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { Fragment, useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { LinkKnop, Pill } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { euro, langeDatum, meervoud } from '../../lib/format';
import { useInzicht } from '../../lib/queries';

/** 0,173 wordt "17%"; onder de 1% "<1%". */
export function procent(deel: number): string {
  const p = Math.round(deel * 100);
  return p === 0 && deel > 0 ? '<1%' : `${p}%`;
}

const SIGNAAL: Record<InzichtSignaal, { tekst: string; toon: 'let-op' | 'neutraal' }> = {
  groot: { tekst: 'Groot aandeel', toon: 'neutraal' },
  gestegen: { tekst: 'Gestegen', toon: 'let-op' },
  nieuw: { tekst: 'Nieuw', toon: 'let-op' },
  gedaald: { tekst: 'Gedaald', toon: 'neutraal' },
  onbekend: { tekst: 'Bestemming onbekend', toon: 'let-op' },
};

function Signalen({ p }: { p: InzichtPost }) {
  if (p.signalen.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {p.signalen.map((s) => (
        <Pill key={s} toon={SIGNAAL[s].toon}>
          {SIGNAAL[s].tekst}
        </Pill>
      ))}
    </span>
  );
}

function Tegel({ label, waarde, sub }: { label: string; waarde: string; sub?: string | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-small text-ink-3">{label}</dt>
      <dd className="num m-0 mt-1 text-[22px] font-[620] tracking-[-0.02em]">{waarde}</dd>
      {sub ? <dd className="m-0 mt-0.5 text-small text-ink-3">{sub}</dd> : null}
    </div>
  );
}

function Totalen({ i }: { i: Inzicht }) {
  return (
    <Card aria-labelledby="kaart-totalen" className="col-span-12">
      <CardHeader
        id="kaart-totalen"
        titel="Per maand, gemiddeld"
        sub={`${langeDatum(i.van)} tot en met ${langeDatum(i.tot)}`}
      />
      <dl className="m-0 grid grid-cols-5 gap-5 smal:grid-cols-2 telefoon:grid-cols-1">
        <Tegel label="Inkomen" waarde={euro(i.inkomen.perMaand, { dec: false })} />
        <Tegel
          label="Uitgaven"
          waarde={euro(i.uitgaven.perMaand, { dec: false })}
          sub={i.eenmalig.aantal > 0 ? `Incl. ${meervoud(i.eenmalig.aantal, 'eenmalige', 'eenmalige')}` : undefined}
        />
        <Tegel
          label="Over"
          waarde={euro(i.over.perMaand, { dec: false })}
          sub={i.over.spaarquote === null ? undefined : `${procent(i.over.spaarquote)} van je inkomen`}
        />
        <Tegel
          label="Waarvan aflossing"
          waarde={euro(i.aflossingen.perMaand, { dec: false })}
          sub="Maakt je schuld kleiner"
        />
        <Tegel
          label="Bestemming onbekend"
          waarde={euro(i.onbekend.perMaand, { dec: false })}
          sub={`${procent(i.onbekend.aandeel)} van je uitgaven`}
        />
      </dl>
    </Card>
  );
}

/** Een waarschuwing als vorig jaar veel nog niet was ingedeeld: dan zegt "vorig jaar" weinig. */
function vorigOnzeker(i: Inzicht): string | null {
  if (!i.vorigOnbekend || i.vorigOnbekend.aandeel < 0.1) return null;
  return `Let op: vorig jaar stond ${procent(i.vorigOnbekend.aandeel)} van de uitgaven op "Te beoordelen" of contant. Vergelijkingen met vorig jaar zijn daardoor onzeker.`;
}

/** De posten met een signaal, de grootste eerst: wat het eerst aandacht verdient. */
function WatOpvalt({ i }: { i: Inzicht }) {
  const posten = i.groepen
    .flatMap((g) => g.categorieen)
    .filter((c) => c.signalen.some((s) => s !== 'groot') || c.aandeelUitgaven >= 0.1)
    .sort((a, b) => b.totaal - a.totaal)
    .slice(0, 8);
  return (
    <Card aria-labelledby="kaart-opvalt" className="col-span-5 self-start smal:col-span-12">
      <CardHeader
        id="kaart-opvalt"
        titel="Wat opvalt"
        sub="Vaste drempels, geen oordeel: wat je ermee doet kies je zelf"
      />
      {posten.length === 0 ? (
        <LegeToestand
          icoon="check"
          titel="Niets bijzonders"
          tekst="Geen post is groot, nieuw, sterk gestegen of onbekend."
        />
      ) : (
        <ul className="m-0 list-none p-0">
          {posten.map((p) => (
            <li key={p.id} className="border-t border-line py-3 first:border-t-0 first:pt-0">
              <p className="m-0 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-[560]">{p.naam}</span>
                <span className="num text-[14px] font-semibold">{euro(p.perMaand, { dec: false })} p/m</span>
              </p>
              <p className="m-0 mt-0.5 text-small text-ink-3">
                {procent(p.aandeelUitgaven)} van je uitgaven
                {p.aandeelInkomen !== null ? `, ${procent(p.aandeelInkomen)} van je inkomen` : ''}
                {p.vorigPerMaand !== null ? `. Vorig jaar ${euro(p.vorigPerMaand, { dec: false })} p/m.` : '.'}
              </p>
              <div className="mt-1.5">
                <Signalen p={p} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {vorigOnzeker(i) ? (
        <p className="m-0 mt-4 flex items-start gap-2 text-small text-warn-ink">
          <Icon naam="alert" maat={14} className="mt-0.5 flex-none" />
          {vorigOnzeker(i)}
        </p>
      ) : null}
      <p className="m-0 mt-4 border-t border-line pt-3 text-small text-ink-3">
        Groot is 10% of meer van je uitgaven; gestegen of nieuw is minstens € 50 per maand meer dan vorig jaar.{' '}
        {i.onbekend.totaal > 0 ? (
          <>
            Deel "Te beoordelen" in onder{' '}
            <Link to="/nakijken" className="underline">
              Nakijken
            </Link>{' '}
            om dit scherper te maken.
          </>
        ) : null}
      </p>
    </Card>
  );
}

function Balk({ deel }: { deel: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-hover">
      <span className="block h-full rounded-full bg-ink-3" style={{ width: `${Math.min(100, deel * 100)}%` }} />
    </span>
  );
}

function PerGroep({ i }: { i: Inzicht }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const wissel = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const zoek = (categorie: string) => ({ categorie: [categorie], van: i.van, tot: i.tot });
  return (
    <Card aria-labelledby="kaart-groepen" className="col-span-7 smal:col-span-12">
      <CardHeader
        id="kaart-groepen"
        titel="Per groep"
        sub={i.vorigVolledig ? 'Met hetzelfde getal van het jaar ervoor' : 'Het jaar ervoor is niet compleet'}
        acties={<LinkKnop to="/budget">Naar budget</LinkKnop>}
      />
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full border-collapse text-[13.5px]">
          <caption className="sr-only">Uitgaven per groep en categorie, per maand gemiddeld</caption>
          <thead>
            <tr className="text-left text-small text-ink-3">
              <th scope="col" className="px-2 pb-2 font-[520]">
                Groep
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-[520]">
                Per maand
              </th>
              <th scope="col" className="w-[22%] px-2 pb-2 font-[520] telefoon:hidden">
                Aandeel
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-[520] telefoon:hidden">
                Vorig jaar
              </th>
            </tr>
          </thead>
          <tbody>
            {i.groepen.map((g) => (
              <Fragment key={g.id}>
                <tr className="border-t border-line align-top">
                  <th scope="row" className="px-2 py-2.5 text-left font-[560]">
                    <button
                      type="button"
                      aria-expanded={open.has(g.id)}
                      onClick={() => wissel(g.id)}
                      className="inline-flex items-center gap-1.5 text-left hover:underline"
                    >
                      <Icon
                        naam="right"
                        maat={13}
                        className={open.has(g.id) ? 'rotate-90 transition-transform' : 'transition-transform'}
                      />
                      {g.naam}
                    </button>
                    <div className="mt-1 pl-5">
                      <Signalen p={g} />
                    </div>
                  </th>
                  <td className="num px-2 py-2.5 text-right font-semibold">{euro(g.perMaand, { dec: false })}</td>
                  <td className="px-2 py-2.5 telefoon:hidden">
                    <span className="flex items-center gap-2">
                      <Balk deel={g.aandeelUitgaven} />
                      <span className="num w-9 flex-none text-right text-small text-ink-3">
                        {procent(g.aandeelUitgaven)}
                      </span>
                    </span>
                  </td>
                  <td className="num px-2 py-2.5 text-right text-ink-3 telefoon:hidden">
                    {g.vorigPerMaand === null ? '—' : euro(g.vorigPerMaand, { dec: false })}
                  </td>
                </tr>
                {open.has(g.id)
                  ? g.categorieen.map((c) => (
                      <tr key={c.id} className="align-top text-ink-2">
                        <th scope="row" className="py-1.5 pr-2 pl-9 text-left font-normal">
                          <Link to="/transacties" search={zoek(c.id)} className="hover:underline">
                            {c.naam}
                          </Link>
                          <span className="ml-1.5 text-small text-ink-3">({c.aantal})</span>
                          {c.signalen.length > 0 ? (
                            <div className="mt-1">
                              <Signalen p={c} />
                            </div>
                          ) : null}
                        </th>
                        <td className="num px-2 py-1.5 text-right">{euro(c.perMaand, { dec: false })}</td>
                        <td className="px-2 py-1.5 telefoon:hidden">
                          <span className="flex items-center gap-2">
                            <Balk deel={c.aandeelUitgaven} />
                            <span className="num w-9 flex-none text-right text-small text-ink-3">
                              {procent(c.aandeelUitgaven)}
                            </span>
                          </span>
                        </td>
                        <td className="num px-2 py-1.5 text-right text-ink-3 telefoon:hidden">
                          {c.vorigPerMaand === null ? '—' : euro(c.vorigPerMaand, { dec: false })}
                        </td>
                      </tr>
                    ))
                  : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Delen({ titel, delen, totaal }: { titel: string; delen: Inzicht['balans']['bezitDelen']; totaal: number }) {
  return (
    <div className="min-w-0">
      <p className="m-0 flex items-baseline justify-between text-small font-medium text-ink-2">
        <span>{titel}</span>
        <span className="num text-[17px] font-semibold text-ink">{euro(totaal, { dec: false })}</span>
      </p>
      {delen.length === 0 ? (
        <p className="m-0 mt-2 text-small text-ink-3">Niets.</p>
      ) : (
        <ul className="m-0 mt-2 list-none p-0">
          {delen.map((d) => (
            <li key={d.sleutel} className="flex justify-between gap-3 border-t border-line py-1.5 text-[13.5px]">
              <span className="truncate">{d.naam}</span>
              <span className="num">{euro(d.waarde, { dec: false })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Bezit tegenover schulden, en of wat je bezit je vaste lasten al betaalt. */
function Balans({ i }: { i: Inzicht }) {
  const b = i.balans;
  return (
    <Card aria-labelledby="kaart-balans" className="col-span-12">
      <CardHeader
        id="kaart-balans"
        titel="Balans"
        sub="Vandaag: wat je bezit, wat je schuldig bent, en wat je bezit voor je verdient"
        acties={<LinkKnop to="/rekeningen">Rekeningen</LinkKnop>}
      />
      <div className="grid grid-cols-3 gap-6 smal:grid-cols-1">
        <Delen titel="Bezit" delen={b.bezitDelen} totaal={b.bezit} />
        <Delen titel="Schulden" delen={b.schuldDelen} totaal={b.schuld} />
        <div className="min-w-0">
          <p className="m-0 flex items-baseline justify-between text-small font-medium text-ink-2">
            <span>Eigen vermogen</span>
            <span className="num text-[17px] font-semibold text-ink">{euro(b.netto, { dec: false })}</span>
          </p>
          <dl className="m-0 mt-2 text-[13.5px]">
            <div className="flex justify-between gap-3 border-t border-line py-1.5">
              <dt>Inkomen uit werk</dt>
              <dd className="num m-0">{euro(b.inkomenUitWerkPerMaand, { dec: false })} p/m</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line py-1.5">
              <dt>Inkomen uit bezit (rente, dividend)</dt>
              <dd className="num m-0">{euro(b.inkomenUitBezitPerMaand, { dec: false })} p/m</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line py-1.5">
              <dt>Vaste lasten</dt>
              <dd className="num m-0">{euro(b.vasteLastenPerMaand, { dec: false })} p/m</dd>
            </div>
          </dl>
          <p className="m-0 mt-2 text-small text-ink-3">
            {b.dekking === null
              ? 'Nog geen vaste lasten herkend onder Terugkerend.'
              : `Je bezit betaalt ${procent(b.dekking)} van je vaste lasten. Hoe dichter bij 100%, hoe minder je van je salaris afhangt.`}
          </p>
        </div>
      </div>
    </Card>
  );
}

const PERIODE_TEKST: Record<InzichtPeriode, string> = { '3m': 'drie', '6m': 'zes', '12m': 'twaalf' };

export function InzichtPage() {
  const [periode, setPeriode] = useState<InzichtPeriode>('12m');
  const q = useInzicht(periode);
  const i = q.data;
  return (
    <>
      <PageHeader
        naam="Inzicht"
        sub={`Waar je geld de afgelopen ${PERIODE_TEKST[periode]} volle maanden heen ging, naast dezelfde maanden een jaar eerder. Feiten uit je eigen cijfers.`}
      />
      <div className="-mt-2 mb-5 flex justify-end">
        <Segmented<InzichtPeriode>
          label="Periode"
          waarde={periode}
          onChange={setPeriode}
          opties={[
            { waarde: '3m', label: '3 maanden' },
            { waarde: '6m', label: '6 maanden' },
            { waarde: '12m', label: '12 maanden' },
          ]}
        />
      </div>
      {i ? (
        i.groepen.length === 0 ? (
          <Card aria-label="Nog geen uitgaven">
            <LegeToestand
              icoon="chart"
              titel="Nog geen uitgaven"
              tekst="Zodra er een volle maand aan uitgaven is, staat hier het overzicht."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-12 gap-5">
            <Totalen i={i} />
            <PerGroep i={i} />
            <WatOpvalt i={i} />
            <Balans i={i} />
          </div>
        )
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Inzicht kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-5" aria-busy="true">
          <span role="status" className="sr-only">
            Inzicht laden…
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
