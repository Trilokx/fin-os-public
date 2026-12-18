import type { Controle, Gezondheid } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import type { IcoonNaam } from '../../components/icons/iconen';
import { PageHeader } from '../../components/shell/PageHeader';
import { Button, LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Schakelaar } from '../../components/ui/Schakelaar';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { useGezondheid, useVernieuw } from '../../lib/queries';
import { usePrivacy, useThema } from '../../lib/weergave';

const STATUS: Record<Controle['status'], { label: string; icoon: IcoonNaam; klasse: string }> = {
  goed: { label: 'In orde', icoon: 'check', klasse: 'bg-in-wash text-in-ink' },
  'let-op': { label: 'Let op', icoon: 'alert', klasse: 'bg-warn-wash text-warn-ink' },
  fout: { label: 'Fout', icoon: 'alert', klasse: 'bg-out-wash text-out-ink' },
  onbekend: { label: 'Onbekend', icoon: 'info', klasse: 'bg-hover text-ink-3' },
};

const GROEPEN: ReadonlyArray<{ groep: Controle['groep']; titel: string }> = [
  { groep: 'gegevens', titel: 'Gegevens' },
  { groep: 'backup', titel: 'Back-up' },
  { groep: 'app', titel: 'De app zelf' },
];

function ControleRegel({ c }: { c: Controle }) {
  const s = STATUS[c.status];
  return (
    <li className="grid grid-cols-[32px_minmax(0,1fr)] items-start gap-x-3 border-t border-line py-3 first:border-t-0">
      <span aria-hidden="true" className={cx('grid size-8 place-items-center rounded-[10px]', s.klasse)}>
        <Icon naam={s.icoon} maat={16} />
      </span>
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-[14px] font-[560]">
          {c.titel}
          <span className={cx('text-small font-normal', c.status === 'goed' ? 'text-in-ink' : 'text-ink-3')}>
            {s.label}
          </span>
        </p>
        <p className="m-0 mt-0.5 text-small text-ink-3">{c.tekst}</p>
      </div>
    </li>
  );
}

function samenvatting(g: Gezondheid): string {
  const s = g.samenvatting;
  const delen = [
    s.fout > 0 ? `${s.fout} fout` : '',
    s.letOp > 0 ? `${s.letOp} let op` : '',
    `${s.goed} in orde`,
    s.onbekend > 0 ? `${s.onbekend} onbekend` : '',
  ].filter(Boolean);
  return delen.join(' · ');
}

function GezondheidKaart({ g }: { g: Gezondheid }) {
  const vernieuw = useVernieuw();
  return (
    <Card aria-labelledby="kaart-gezondheid" className="col-span-7 smal:col-span-12">
      <CardHeader
        id="kaart-gezondheid"
        titel="Datagezondheid"
        sub={`${samenvatting(g)}. Elke controle, ook wat goed gaat.`}
        acties={
          <Button
            className="h-9 px-3.5"
            disabled={vernieuw.isPending}
            onClick={() =>
              vernieuw.mutate(undefined, {
                onSuccess: () => toon('Gegevens ververst.'),
                onError: (e) => toon(e.message),
              })
            }
          >
            {vernieuw.isPending ? 'Bezig…' : 'Nu verversen'}
          </Button>
        }
      />
      {GROEPEN.map(({ groep, titel }) => {
        const lijst = g.controles.filter((c) => c.groep === groep);
        if (lijst.length === 0) return null;
        return (
          <section key={groep} aria-label={titel} className="mt-3 first-of-type:mt-0">
            <h3 className="m-0 mb-1 text-[11.5px] font-semibold tracking-[0.05em] text-ink-3 uppercase">{titel}</h3>
            <ul className="m-0 list-none p-0">
              {lijst.map((c) => (
                <ControleRegel key={c.sleutel} c={c} />
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}

function BankKaart({ g }: { g: Gezondheid }) {
  const lijst = g.controles.filter((c) => c.groep === 'bank');
  return (
    <Card aria-labelledby="kaart-bank" className="w-full">
      <CardHeader id="kaart-bank" titel="Bankkoppelingen" sub="Via Enable Banking in Actual." />
      <ul className="m-0 list-none p-0">
        {lijst.map((c) => (
          <ControleRegel key={c.sleutel} c={c} />
        ))}
      </ul>
      <div className="mt-4 rounded-tile border border-line bg-surface-2 p-3.5 text-small">
        <p className="m-0 font-[560]">Opnieuw koppelen</p>
        <ol className="m-0 mt-1.5 list-decimal space-y-1 pl-5 text-ink-2">
          <li>Open Actual op https://localhost:5006 en kies de rekening.</li>
          <li>Kies bank-sync en koppel opnieuw; log in bij je bank en geef toestemming.</li>
          <li>
            Zet de nieuwe vervaldatum in <code>config/enablebanking-sessies.csv</code> (koppeltijd + 90 dagen), of met
            de sessie-ID: <code>py tools/eb_verval.py</code>.
          </li>
        </ol>
        <p className="m-0 mt-2 text-ink-3">Vanaf twee weken vooraf krijg je een melding.</p>
      </div>
    </Card>
  );
}

function RegelsKaart({ g }: { g: Gezondheid }) {
  const c = g.controles.find((x) => x.sleutel === 'regels');
  return (
    <Card aria-labelledby="kaart-regels-kort" className="w-full">
      <CardHeader
        id="kaart-regels-kort"
        titel="Regels"
        sub={c?.tekst ?? 'Waarmee Actual nieuwe transacties vanzelf indeelt.'}
        acties={<LinkKnop to="/instellingen/regels">Bekijk</LinkKnop>}
      />
    </Card>
  );
}

function WeergaveKaart() {
  const { thema, wissel: wisselThema } = useThema();
  const { verborgen, wissel: wisselPrivacy } = usePrivacy();
  return (
    <Card aria-labelledby="kaart-weergave" className="w-full">
      <CardHeader id="kaart-weergave" titel="Weergave" sub="Geldt meteen, op dit apparaat." />
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="instelling-donker" className="text-body">
            Donker thema
          </label>
          <Schakelaar id="instelling-donker" aan={thema === 'dark'} onChange={wisselThema} />
        </div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="instelling-privacy" className="text-body">
            Bedragen verbergen
            <span className="block text-small text-ink-3">Handig als iemand meekijkt.</span>
          </label>
          <Schakelaar id="instelling-privacy" aan={verborgen} onChange={wisselPrivacy} />
        </div>
      </div>
    </Card>
  );
}

export function InstellingenPage() {
  const q = useGezondheid();
  const g = q.data;
  return (
    <>
      <PageHeader naam="Instellingen" sub="Of je de cijfers kunt vertrouwen, je bankkoppelingen en de weergave." />
      {g ? (
        <div className="grid grid-cols-12 gap-5">
          <GezondheidKaart g={g} />
          <div className="col-span-5 flex flex-col gap-5 smal:col-span-12">
            <BankKaart g={g} />
            <WeergaveKaart />
            <RegelsKaart g={g} />
            <Card aria-labelledby="kaart-indeling-kort" className="w-full">
              <CardHeader
                id="kaart-indeling-kort"
                titel="Rekeningen indelen"
                sub="Welke rekening betaalrekening, spaarpot, creditcard of verborgen is."
                acties={<LinkKnop to="/instellingen/rekeningen">Bekijk</LinkKnop>}
              />
            </Card>
            <Card aria-labelledby="kaart-creditcard-kort" className="w-full">
              <CardHeader
                id="kaart-creditcard-kort"
                titel="Creditcard-export"
                sub={
                  g.controles.find((c) => c.sleutel === 'creditcard')?.tekst ?? 'Kaartuitgaven uit de export van ING.'
                }
                acties={<LinkKnop to="/instellingen/creditcard">Importeer</LinkKnop>}
              />
            </Card>
            <Card aria-labelledby="kaart-categorieen-kort" className="w-full">
              <CardHeader
                id="kaart-categorieen-kort"
                titel="Categorieën"
                sub="Je categorieën per groep; een categorie toevoegen."
                acties={<LinkKnop to="/instellingen/categorieen">Bekijk</LinkKnop>}
              />
            </Card>
          </div>
        </div>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De datagezondheid kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-5" aria-busy="true">
          <span role="status" className="sr-only">
            Instellingen laden…
          </span>
          <Card aria-hidden="true" className="col-span-7 smal:col-span-12">
            <Skelet className="h-96 w-full" />
          </Card>
          <Card aria-hidden="true" className="col-span-5 smal:col-span-12">
            <Skelet className="h-60 w-full" />
          </Card>
        </div>
      )}
    </>
  );
}
