import type { BudgetLaag, BudgetVoorstel } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Amount } from '../../components/ui/Amount';
import { Button, LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { toon } from '../../components/ui/Toast';
import { wisBudgetConcept, zetBudgetConcept, zetBudgetInActual } from '../../lib/api';
import { cx } from '../../lib/cx';
import { bedragTekst, maandNaam, meervoud } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';
import { SLEUTELS } from '../../lib/queries';
import { centenUitInvoer, invoerUitCenten } from '../../lib/transactiefilter';
import { LAAG_NAAM, LAAG_UITLEG } from './labels';

type Categorie = BudgetVoorstel['lagen'][number]['categorieen'][number];

/** Het concept bijwerken; het antwoord is het nieuwe voorstel met alle totalen van de server. */
function useConcept() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: zetBudgetConcept,
    onSuccess: (v) => {
      client.setQueryData(SLEUTELS.budgetVoorstel, v);
      void client.invalidateQueries({ queryKey: ['budget'], exact: false, refetchType: 'none' });
    },
    onError: (fout) => toon(`Opslaan mislukt. ${fout.message}`),
  });
}

function BedragVeld({ c }: { c: Categorie }) {
  const concept = useConcept();
  const [tekst, setTekst] = useState<string | null>(null);
  const waarde = tekst ?? (c.eigen === null ? '' : invoerUitCenten(c.eigen));
  const ongeldig = tekst !== null && tekst.trim() !== '' && centenUitInvoer(tekst) === undefined;
  const bewaar = () => {
    if (tekst === null) return;
    const schoon = tekst.trim();
    const centen = schoon === '' ? null : centenUitInvoer(schoon);
    setTekst(null);
    if (centen === undefined || centen === c.eigen) return;
    concept.mutate({ categorie: c.id, bedrag: centen });
  };
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className="text-small text-ink-3" aria-hidden="true">
        €
      </span>
      <input
        inputMode="decimal"
        value={waarde}
        placeholder={invoerUitCenten(c.voorstel)}
        aria-label={`Plan voor ${c.naam} per maand, in euro; leeg is het voorstel van ${bedragTekst(c.voorstel)}`}
        aria-invalid={ongeldig}
        onChange={(e) => setTekst(e.target.value)}
        onBlur={bewaar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setTekst(null);
        }}
        className={cx(
          'num h-9 w-[92px] rounded-lg border bg-surface px-2.5 text-right text-body outline-none placeholder:text-ink-3 focus:border-ink',
          ongeldig ? 'border-out-ink' : c.eigen === null ? 'border-line-strong' : 'border-ink',
        )}
      />
    </div>
  );
}

/** De laag kiezen voor een categorie; terug naar het voorstel kan altijd. */
function LaagKiezer({ c, laag }: { c: Categorie; laag: BudgetLaag }) {
  const concept = useConcept();
  if (c.lagenMogelijk.length <= 1) return null;
  return (
    <select
      aria-label={`Laag van ${c.naam}`}
      value={laag}
      disabled={concept.isPending}
      onChange={(e) => {
        const nieuw = e.target.value as BudgetLaag;
        concept.mutate({ categorie: c.id, laag: nieuw === c.laagVoorstel ? null : nieuw });
      }}
      className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-small text-ink-2 outline-none focus:border-ink"
    >
      {c.lagenMogelijk.map((l) => (
        <option key={l} value={l}>
          {LAAG_NAAM[l]}
          {l === c.laagVoorstel ? ' (voorstel)' : ''}
        </option>
      ))}
    </select>
  );
}

function LaagKaart({ laag }: { laag: BudgetVoorstel['lagen'][number] }) {
  const [alles, setAlles] = useState(false);
  const zichtbaar = alles
    ? laag.categorieen
    : laag.categorieen.filter((c) => c.bedrag > 0 || c.gemiddeld > 0 || c.eigen !== null);
  const verborgen = laag.categorieen.length - zichtbaar.length;
  const id = `laag-${laag.laag}`;
  return (
    <Card aria-labelledby={id} className="col-span-12">
      <CardHeader
        id={id}
        titel={LAAG_NAAM[laag.laag]}
        sub={LAAG_UITLEG[laag.laag]}
        acties={<Amount centen={laag.totaal} className="text-[15px] font-semibold" />}
      />
      {/* Op een telefoon wordt elke rij een blokje: naam bovenaan, voorstel en plan eronder, de laag daaronder. */}
      <div className="-mx-2 overflow-x-auto telefoon:overflow-visible">
        <table className="w-full min-w-[560px] border-collapse text-small telefoon:block telefoon:min-w-0">
          <caption className="sr-only">
            {LAAG_NAAM[laag.laag]}: per categorie het gemiddelde, het voorstel en het plan per maand
          </caption>
          <thead className="telefoon:hidden">
            <tr className="text-micro text-ink-3">
              <th scope="col" className="px-2 pb-2 text-left font-medium">
                Categorie
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-medium">
                Gemiddeld
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-medium">
                Voorstel
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-medium">
                Plan per maand
              </th>
              <th scope="col" className="px-2 pb-2 text-right font-medium">
                Laag
              </th>
            </tr>
          </thead>
          <tbody className="telefoon:block">
            {zichtbaar.map((c) => (
              <tr
                key={c.id}
                className="border-t border-line telefoon:grid telefoon:grid-cols-[minmax(0,1fr)_auto] telefoon:items-center telefoon:gap-x-3 telefoon:py-2"
              >
                <td className="px-2 py-2 telefoon:col-span-2 telefoon:pb-1">
                  <span className="block text-[13.5px] font-[560]">{c.naam}</span>
                  <span className="text-small text-ink-3">
                    {c.groep} · {c.maandenActief} van 6 maanden
                    {c.laagBron === 'geschat' ? ' · laag geschat' : ''}
                  </span>
                </td>
                <td className="px-2 py-2 text-right telefoon:hidden">
                  <Amount centen={c.gemiddeld} toon="gedempt" />
                </td>
                <td className="px-2 py-2 text-right telefoon:py-0 telefoon:text-left">
                  <span className="hidden text-ink-3 telefoon:inline">Voorstel </span>
                  <Amount centen={c.voorstel} opties={{ dec: false }} />
                </td>
                <td className="px-2 py-2 telefoon:py-0">
                  <BedragVeld c={c} />
                </td>
                <td className="px-2 py-2 text-right telefoon:col-span-2 telefoon:pt-1.5 telefoon:text-left">
                  <LaagKiezer c={c} laag={laag.laag} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {verborgen > 0 || alles ? (
        <button type="button" className={cx(LINKKNOP, 'mt-3')} onClick={() => setAlles((a) => !a)}>
          {alles
            ? 'Toon alleen wat er speelt'
            : `Toon ook ${meervoud(verborgen, 'categorie', 'categorieën')} zonder uitgaven`}
        </button>
      ) : null}
    </Card>
  );
}

/**
 * Het plan naar Actual: eerst zeggen wat er gebeurt, dan pas schrijven. Na
 * afloop een melding met "Ongedaan maken"; ook later terug te draaien via
 * Recente wijzigingen.
 */
function NaarActual({ v, tracking }: { v: BudgetVoorstel; tracking: boolean }) {
  const [vragen, setVragen] = useState(false);
  const client = useQueryClient();
  const { mutate: draai } = useTerugdraaien();
  const zet = useMutation({
    mutationFn: zetBudgetInActual,
    onSuccess: (u) => {
      setVragen(false);
      void client.invalidateQueries();
      if (!u.groep) {
        toon('Actual had dit plan al.');
        return;
      }
      const groep = u.groep;
      toon(`Plan in Actual gezet: ${meervoud(u.aantal, 'bedrag', 'bedragen')}.`, {
        actie: { label: 'Ongedaan maken', onClick: () => draai(groep) },
      });
    },
    onError: (fout) => toon(`In Actual zetten mislukt. ${fout.message}`),
  });
  if (!vragen) {
    return (
      <Button variant="primair" onClick={() => setVragen(true)}>
        {tracking ? 'Wijzigingen in Actual zetten…' : 'Dit plan in Actual zetten…'}
      </Button>
    );
  }
  return (
    <fieldset className="m-0 mt-4 rounded-tile border border-ink p-4">
      <legend className="sr-only">Plan in Actual zetten</legend>
      <p className="m-0 text-body font-[560]">
        Elke categorie krijgt voor {maandNaam(v.plan.van)} t/m {maandNaam(v.plan.tot)} het bedrag uit &quot;Plan per
        maand&quot;.
      </p>
      <p className="m-0 mt-1 text-small text-ink-3">
        {tracking
          ? 'Alleen wat verschilt wordt aangepast.'
          : 'Actual schakelt over naar een tracking-budget. Je huidige envelopbudget blijft in Actual bewaard en komt terug als je dit ongedaan maakt.'}{' '}
        Transacties, categorieën en regels veranderen niet.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primair" disabled={zet.isPending} onClick={() => zet.mutate()}>
          {zet.isPending ? 'Bezig…' : 'Ja, zet in Actual'}
        </Button>
        <Button disabled={zet.isPending} onClick={() => setVragen(false)}>
          Annuleer
        </Button>
      </div>
    </fieldset>
  );
}

/** Het voorstel voor een schoon budget, met jouw aanpassingen; alleen in de app tot je het in Actual zet. */
export function Voorstel({ v, tracking = false }: { v: BudgetVoorstel; tracking?: boolean }) {
  const client = useQueryClient();
  const wis = useMutation({
    mutationFn: wisBudgetConcept,
    onSuccess: (nieuw) => {
      client.setQueryData(SLEUTELS.budgetVoorstel, nieuw);
      toon('Alles staat weer op het voorstel.');
    },
    onError: (fout) => toon(`Terugzetten mislukt. ${fout.message}`),
  });
  const aangepast = v.lagen.some((l) => l.categorieen.some((c) => c.eigen !== null || c.laagBron === 'eigen'));
  return (
    <div className="grid grid-cols-12 gap-5">
      <Card aria-labelledby="kaart-plan" className="col-span-12">
        <CardHeader
          id="kaart-plan"
          titel={`Plan voor ${maandNaam(v.plan.van)} t/m ${maandNaam(v.plan.tot)}`}
          sub={`Uit het gemiddelde van ${maandNaam(v.basis.van)} t/m ${maandNaam(v.basis.tot)}${v.eenmalig > 0 ? `, zonder ${meervoud(v.eenmalig, 'eenmalige transactie', 'eenmalige transacties')}` : ''}; niet-maandelijks over een heel jaar. Afgerond op € ${v.afronding / 100}.`}
          acties={
            aangepast ? (
              <button type="button" className={LINKKNOP} disabled={wis.isPending} onClick={() => wis.mutate()}>
                Alles terug naar het voorstel
              </button>
            ) : null
          }
        />
        <dl className="m-0 grid grid-cols-4 gap-4 telefoon:grid-cols-2">
          {(
            [
              ['Inkomen (gemiddeld)', v.inkomen, 'geen'],
              ['Uitgaven (plan)', v.uitgaven, 'geen'],
              ['Sparen (plan)', v.sparen, 'geen'],
              [v.ruimte >= 0 ? 'Ruimte' : 'Tekort', v.ruimte, v.ruimte >= 0 ? 'positief' : 'negatief'],
            ] as const
          ).map(([label, centen, kleur]) => (
            <div key={label} className="rounded-tile border border-line bg-surface-2 p-3.5">
              <dt className="text-small text-ink-3">{label}</dt>
              <dd className="m-0 mt-1">
                <Amount
                  centen={centen}
                  opties={{ dec: false, ...(label === 'Ruimte' || label === 'Tekort' ? { plus: true } : {}) }}
                  toon={kleur}
                  className="text-[20px] font-semibold"
                />
              </dd>
            </div>
          ))}
        </dl>
        <p className="m-0 mt-4 text-small text-ink-3">
          Dit is een concept in de app: pas bedragen en lagen gerust aan. In Actual verandert niets tot je het daar zet.
        </p>
        <div className="mt-3">
          <NaarActual v={v} tracking={tracking} />
        </div>
      </Card>
      {v.lagen.map((l) => (
        <LaagKaart key={l.laag} laag={l} />
      ))}
    </div>
  );
}
