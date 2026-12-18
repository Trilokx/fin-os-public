import { MaandSchema } from '@finos/shared';
import { getRouteApi } from '@tanstack/react-router';
import { useMemo } from 'react';
import { z } from 'zod';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { IconButton } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { maandNaam, meervoud } from '../../lib/format';
import { useBudget, useBudgetVoorstel } from '../../lib/queries';
import { Maanden } from './Maanden';
import { Voorstel } from './Voorstel';

const optioneel = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

/** Wat je ziet staat in het adres: het voorstel of de maanden, vanaf welke maand en hoeveel. */
export const BudgetZoekSchema = z.object({
  weergave: optioneel(z.enum(['voorstel', 'maanden'])),
  van: optioneel(MaandSchema),
  aantal: optioneel(z.number().int().min(1).max(5)),
});

const route = getRouteApi('/budget');

/** Deze maand in Nederland. */
const dezeMaand = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date()).slice(0, 7);

function plusMaanden(maand: string, n: number): string {
  const [j, m] = maand.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(j, m - 1 + n, 1)).toISOString().slice(0, 7);
}

function Gezondheid({
  g,
  soort,
}: {
  g: { negatieveBegrotingen: number; vooruitBegroot: number; gespiegeldeMaanden: number };
  soort: string | null;
}) {
  const iets = g.negatieveBegrotingen + g.vooruitBegroot + g.gespiegeldeMaanden > 0;
  return (
    <Card aria-labelledby="kaart-gezondheid" className="col-span-12">
      <CardHeader
        id="kaart-gezondheid"
        titel="Het budget in Actual"
        sub={
          soort === 'tracking'
            ? 'Actual voert een tracking-budget: elke maand begint opnieuw, zoals het flexibele budget bedoeld is.'
            : 'Actual voert nu een envelopbudget. Het voorstel hieronder gaat uit van een tracking-budget, zonder het huidige te wissen.'
        }
      />
      {iets ? (
        <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-body">
          {g.gespiegeldeMaanden > 0 ? (
            <li className="flex items-center gap-2">
              <Icon naam="alert" maat={16} className="text-warn-ink" />
              {meervoud(g.gespiegeldeMaanden, 'maand', 'maanden')} waarin begroot gelijk was aan besteed
            </li>
          ) : null}
          {g.negatieveBegrotingen > 0 ? (
            <li className="flex items-center gap-2">
              <Icon naam="alert" maat={16} className="text-warn-ink" />
              {meervoud(g.negatieveBegrotingen, 'negatieve begroting', 'negatieve begrotingen')}
            </li>
          ) : null}
          {g.vooruitBegroot > 0 ? (
            <li className="flex items-center gap-2">
              <Icon naam="alert" maat={16} className="text-warn-ink" />
              {meervoud(g.vooruitBegroot, 'begroting', 'begrotingen')} vooruit
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="m-0 flex items-center gap-2 text-body">
          <Icon naam="check" maat={16} className="text-in-ink" />
          Geen negatieve, vooruit of gespiegelde begrotingen.
        </p>
      )}
    </Card>
  );
}

function Laden() {
  return (
    <div className="grid grid-cols-12 gap-5" aria-busy="true">
      <span role="status" className="sr-only">
        Budget laden…
      </span>
      <Card aria-hidden="true" className="col-span-12">
        <Skelet className="mb-4 h-4 w-48" />
        <Skelet className="h-24 w-full" />
      </Card>
      <Card aria-hidden="true" className="col-span-12">
        <Skelet className="h-72 w-full" />
      </Card>
    </div>
  );
}

export function BudgetPage() {
  const zoek = route.useSearch();
  const navigeer = route.useNavigate();
  const nu = dezeMaand();
  const aantal = zoek.aantal ?? 3;
  const van = zoek.van ?? plusMaanden(nu, -(aantal - 1));
  const vraag = useMemo(() => ({ van, maanden: aantal }), [van, aantal]);
  const budget = useBudget(vraag);
  const voorstel = useBudgetVoorstel();
  const weergave = zoek.weergave ?? (budget.data?.soort === 'tracking' ? 'maanden' : 'voorstel');
  const zet = (nieuw: Partial<typeof zoek>) =>
    void navigeer({ search: (oud) => ({ ...oud, ...nieuw }), replace: true, resetScroll: false });

  const keuzes = (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Segmented<'voorstel' | 'maanden'>
        label="Wat je ziet"
        waarde={weergave}
        onChange={(w) => zet({ weergave: w })}
        opties={[
          { waarde: 'voorstel', label: 'Voorstel' },
          { waarde: 'maanden', label: 'Maanden' },
        ]}
      />
      {weergave === 'maanden' ? (
        <>
          <Segmented<string>
            label="Aantal maanden"
            waarde={String(aantal)}
            onChange={(a) => zet({ aantal: Number(a), van: undefined })}
            opties={[1, 3, 5].map((n) => ({
              waarde: String(n),
              label: `${n} mnd`,
              aria: meervoud(n, 'maand', 'maanden'),
            }))}
          />
          <div className="flex items-center gap-1">
            <IconButton
              icoon="left"
              maat="sm"
              label="Eerdere maanden"
              onClick={() => zet({ van: plusMaanden(van, -1) })}
            />
            <span className="min-w-[150px] text-center text-small font-[540]">
              {aantal === 1 ? maandNaam(van) : `${maandNaam(van)} – ${maandNaam(plusMaanden(van, aantal - 1))}`}
            </span>
            <IconButton
              icoon="right"
              maat="sm"
              label="Latere maanden"
              onClick={() => zet({ van: plusMaanden(van, 1) })}
            />
          </div>
        </>
      ) : null}
    </div>
  );

  const fout = budget.error ?? voorstel.error;
  return (
    <>
      <PageHeader
        naam="Budget"
        sub="Wat is het plan? Per laag: vaste lasten, niet elke maand, flexibel, zakelijk en sparen."
      />
      {keuzes}
      {budget.data && voorstel.data ? (
        <div className="grid grid-cols-12 gap-5">
          <Gezondheid g={budget.data.gezondheid} soort={budget.data.soort} />
          {weergave === 'voorstel' ? (
            <div className="col-span-12">
              <Voorstel v={voorstel.data} tracking={budget.data.soort === 'tracking'} />
            </div>
          ) : (
            <Maanden b={budget.data} />
          )}
        </div>
      ) : fout ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Het budget kon niet worden geladen"
            tekst={fout.message}
            opnieuw={() => {
              void budget.refetch();
              void voorstel.refetch();
            }}
          />
        </Card>
      ) : (
        <Laden />
      )}
    </>
  );
}
