import type { CategorieOmzetting, Opties } from '@finos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useId, useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, LINKKNOP, Pill } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { haalCategorieGebruik, maakCategorie, voegCategorieSamen } from '../../lib/api';
import { meervoud } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';
import { useCategorieVoorstel, useOpties } from '../../lib/queries';

const TELT: Record<CategorieOmzetting['groepen'][number]['telt'], string> = {
  inkomen: 'Inkomen',
  uitgave: 'Uitgave',
  vermogen: 'Vermogen, geen uitgave',
  intern: 'Intern, telt nergens',
};

function Gevolgen({ v }: { v: CategorieOmzetting }) {
  const g = v.gevolgen;
  return (
    <Card aria-labelledby="kaart-gevolgen" className="mb-5">
      <CardHeader
        id="kaart-gevolgen"
        titel={v.klaar ? 'Omgezet' : 'Wat er verandert'}
        sub={
          v.klaar
            ? `Je categorieën zijn de ${v.na.categorieen} uit het voorstel.`
            : `${v.voor.categorieen} categorieën in ${v.voor.groepen} groepen worden ${v.na.categorieen} in ${v.na.groepen}.`
        }
      />
      {v.klaar ? null : (
        <>
          <dl className="m-0 grid grid-cols-4 gap-3 smal:grid-cols-2 telefoon:grid-cols-1">
            {(
              [
                ['Samengevoegd', `${g.samengevoegd} categorieën`],
                ['Transacties die meeverhuizen', String(g.transactiesVerplaatst)],
                ['Regels die omgezet worden', String(g.regelsOmgezet)],
                ['Begrote bedragen die worden opgeteld', String(g.begrotingenOpgeteld)],
              ] as const
            ).map(([label, waarde]) => (
              <div key={label} className="rounded-tile border border-line bg-surface-2 p-3.5">
                <dt className="text-small text-ink-3">{label}</dt>
                <dd className="num m-0 mt-1 text-[18px] font-semibold">{waarde}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0 mt-4 text-body">
            Gemiddelde uitgaven per maand (laatste 12 maanden):{' '}
            <Amount centen={g.uitgavenPerMaand.nu} opties={{ dec: false }} className="font-semibold" /> →{' '}
            <Amount centen={g.uitgavenPerMaand.na} opties={{ dec: false }} className="font-semibold" />
          </p>
          {g.teltAnders.length > 0 ? (
            <ul className="m-0 mt-2 list-none p-0 text-small text-ink-2">
              {g.teltAnders.map((x) => (
                <li key={x.naam}>
                  {x.naam}: {x.van} → {x.naar} (gemiddeld <Amount centen={x.perMaand} opties={{ dec: false }} /> per
                  maand)
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-4 flex items-start gap-2 rounded-tile border border-line bg-surface-2 p-3.5 text-small">
            <Icon naam="info" maat={16} className="mt-0.5 flex-none text-ink-3" />
            <p className="m-0 text-ink-2">
              Transacties, bedragen en inkomsten blijven gelijk; alleen de indeling verandert. Dit is niet terug te
              draaien met "Ongedaan maken": vooraf komt er een herstelpunt van de hele administratie. Uitvoeren gebeurt
              na je akkoord.
            </p>
          </div>
        </>
      )}
      {v.fouten.length > 0 && !v.klaar ? (
        <div role="alert" className="mt-4 flex items-start gap-2 text-small text-out-ink">
          <Icon naam="alert" maat={15} className="mt-0.5 flex-none" />
          <div>
            <p className="m-0 font-[560]">Het voorstel past niet op je administratie:</p>
            <ul className="m-0 list-none p-0">
              {v.fouten.slice(0, 8).map((f) => (
                <li key={f}>{f}</li>
              ))}
              {v.fouten.length > 8 ? <li>en nog {v.fouten.length - 8}.</li> : null}
            </ul>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function Voorstel({ v }: { v: CategorieOmzetting }) {
  return (
    <div className="grid grid-cols-2 gap-5 smal:grid-cols-1">
      {v.groepen.map((g, i) => (
        <Card key={g.naam} aria-labelledby={`nieuwe-groep-${i}`}>
          <CardHeader id={`nieuwe-groep-${i}`} titel={g.naam} acties={<Pill>{TELT[g.telt]}</Pill>} />
          <ul className="m-0 list-none p-0">
            {g.categorieen.map((c) => (
              <li key={c.naam} className="border-t border-line py-2.5 first:border-t-0">
                <p className="m-0 text-[14px] font-[560]">{c.naam}</p>
                {v.klaar ? null : (
                  <p className="m-0 mt-0.5 text-small text-ink-3">
                    ←{' '}
                    {c.van
                      .map((x) => `${x.naam} (${meervoud(x.transacties, 'transactie', 'transacties')})`)
                      .join(' + ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

const VELD =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-body outline-none focus:border-ink';
const NIEUWE_GROEP = '~nieuw';

/** De uitgavengroepen waarin een nieuwe categorie kan (geen inkomen, geen groepen van de app zelf). */
function uitgavenGroepen(categorieen: Opties['categorieen']): string[] {
  const inkomen = new Set(categorieen.filter((c) => c.inkomen).map((c) => c.groepId));
  const namen = new Map<string, string>();
  for (const c of categorieen) if (!inkomen.has(c.groepId) && !c.groepId.startsWith('~')) namen.set(c.groepId, c.groep);
  return [...new Set(namen.values())];
}

function Toevoegen({ categorieen }: { categorieen: Opties['categorieen'] }) {
  const client = useQueryClient();
  const terug = useTerugdraaien();
  const groepen = uitgavenGroepen(categorieen);
  const [naam, setNaam] = useState('');
  const [groep, setGroep] = useState(groepen[0] ?? NIEUWE_GROEP);
  const [nieuweGroep, setNieuweGroep] = useState('');
  const maak = useMutation({
    mutationFn: maakCategorie,
    onSuccess: (u) => {
      setNaam('');
      setNieuweGroep('');
      toon(
        u.groepNieuw
          ? `"${u.naam}" toegevoegd in de nieuwe groep "${u.groepNaam}"`
          : `"${u.naam}" toegevoegd aan ${u.groepNaam}`,
        { actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(u.groep) } },
      );
    },
    onError: (fout) => toon(`Toevoegen mislukt. ${fout.message}`),
    onSettled: () => client.invalidateQueries(),
  });
  const groepNaam = groep === NIEUWE_GROEP ? nieuweGroep.trim() : groep;
  const klaar = naam.trim().length >= 2 && groepNaam.length >= 2;
  const verstuur = (e: FormEvent) => {
    e.preventDefault();
    if (klaar) maak.mutate({ naam: naam.trim(), groep: groepNaam });
  };
  return (
    <Card aria-labelledby="kaart-toevoegen" className="mb-5">
      <CardHeader
        id="kaart-toevoegen"
        titel="Categorie toevoegen"
        sub="Voor uitgaven die nergens goed passen. Zolang er niets op staat, kun je het ongedaan maken."
      />
      <form className="grid grid-cols-[1fr_1fr_auto] items-end gap-4 smal:grid-cols-1" onSubmit={verstuur}>
        <label className="text-small font-medium text-ink-2">
          Naam
          <input
            autoComplete="off"
            className={`${VELD} mt-1.5`}
            value={naam}
            maxLength={40}
            onChange={(e) => setNaam(e.target.value)}
          />
        </label>
        <div className="grid gap-2">
          <label className="text-small font-medium text-ink-2">
            Groep
            <select className={`${VELD} mt-1.5`} value={groep} onChange={(e) => setGroep(e.target.value)}>
              {groepen.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
              <option value={NIEUWE_GROEP}>Nieuwe groep…</option>
            </select>
          </label>
          {groep === NIEUWE_GROEP ? (
            <label className="text-small font-medium text-ink-2">
              Naam van de nieuwe groep
              <input
                autoComplete="off"
                className={`${VELD} mt-1.5`}
                value={nieuweGroep}
                maxLength={40}
                onChange={(e) => setNieuweGroep(e.target.value)}
              />
            </label>
          ) : null}
        </div>
        <Button type="submit" variant="primair" disabled={!klaar || maak.isPending}>
          {maak.isPending ? 'Bezig…' : 'Toevoegen'}
        </Button>
      </form>
    </Card>
  );
}

/** Je categorieën zoals ze nu in Actual staan, per groep. */
type OptieCategorie = Opties['categorieen'][number];

/**
 * Samenvoegen met een andere categorie: eerst zien wat eraan hangt, dan kiezen
 * waarheen. Transacties en regels gaan mee; deze categorie wordt verborgen en is
 * met "Ongedaan maken" terug te halen.
 */
function Samenvoegen({ c, alle, onKlaar }: { c: OptieCategorie; alle: Opties['categorieen']; onKlaar: () => void }) {
  const client = useQueryClient();
  const terug = useTerugdraaien();
  const id = useId();
  const kandidaten = alle.filter(
    (x) => x.id !== c.id && !x.verborgen && !x.groepId.startsWith('~') && x.inkomen === c.inkomen,
  );
  const [naar, setNaar] = useState(kandidaten[0]?.id ?? '');
  const gebruik = useQuery({ queryKey: ['categorie-gebruik', c.id], queryFn: () => haalCategorieGebruik(c.id) });
  const voeg = useMutation({
    mutationFn: () => voegCategorieSamen(c.id, naar),
    onSuccess: (u) => {
      const doel = kandidaten.find((x) => x.id === naar)?.naam ?? 'de gekozen categorie';
      toon(
        `"${c.naam}" samengevoegd met "${doel}": ${meervoud(u.transacties, 'transactie', 'transacties')} en ${meervoud(u.regels, 'regel', 'regels')} verplaatst`,
        {
          actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(u.groep) },
        },
      );
      onKlaar();
    },
    onError: (fout) => toon(`Samenvoegen mislukt. ${fout.message}`),
    onSettled: () => client.invalidateQueries(),
  });
  const g = gebruik.data;
  return (
    <div className="mt-2 rounded-tile border border-line bg-surface-2 p-3 text-small">
      {g ? (
        <p className="m-0 text-ink-2">
          Op "{c.naam}" staan {meervoud(g.transacties, 'transactie', 'transacties')} en{' '}
          {meervoud(g.regels, 'regel', 'regels')}. Die gaan mee; "{c.naam}" wordt daarna verborgen.
          {g.begroteMaanden > 0
            ? ` In ${meervoud(g.begroteMaanden, 'maand staat', 'maanden staat')} een budget: dat blijft bij de verborgen categorie, zet het zo nodig om onder Budget.`
            : ''}
        </p>
      ) : gebruik.isError ? (
        <p className="m-0 text-out-ink">{gebruik.error.message}</p>
      ) : (
        <p className="m-0 text-ink-3">Tellen wat eraan hangt…</p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label htmlFor={id} className="grid gap-1 font-medium text-ink-2">
          Samenvoegen met
          <select id={id} className={`${VELD} h-10`} value={naar} onChange={(e) => setNaar(e.target.value)}>
            {kandidaten.map((k) => (
              <option key={k.id} value={k.id}>
                {k.naam} ({k.groep})
              </option>
            ))}
          </select>
        </label>
        <Button variant="primair" disabled={!g || !naar || voeg.isPending} onClick={() => voeg.mutate()}>
          {voeg.isPending ? 'Bezig…' : 'Samenvoegen'}
        </Button>
        <Button onClick={onKlaar}>Annuleren</Button>
      </div>
    </div>
  );
}

/** Je categorieën zoals ze nu in Actual staan, per groep, met samenvoegen per categorie. */
function Huidig({ categorieen }: { categorieen: Opties['categorieen'] }) {
  const [open, setOpen] = useState<string | null>(null);
  const perGroep = new Map<string, OptieCategorie[]>();
  for (const c of categorieen) {
    if (c.verborgen || c.groepId.startsWith('~')) continue;
    perGroep.set(c.groep, [...(perGroep.get(c.groep) ?? []), c]);
  }
  return (
    <div className="grid grid-cols-3 gap-5 smal:grid-cols-2 telefoon:grid-cols-1">
      {[...perGroep].map(([groep, lijst], i) => (
        <Card key={groep} aria-labelledby={`groep-${i}`}>
          <CardHeader id={`groep-${i}`} titel={groep} />
          <ul className="m-0 list-none p-0">
            {lijst.map((c) => (
              <li key={c.id} className="border-t border-line py-2 text-[14px] first:border-t-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{c.naam}</span>
                  {open === c.id ? null : (
                    <button
                      type="button"
                      className={`${LINKKNOP} flex-none text-small`}
                      aria-label={`${c.naam} samenvoegen met een andere categorie`}
                      onClick={() => setOpen(c.id)}
                    >
                      Samenvoegen…
                    </button>
                  )}
                </div>
                {open === c.id ? <Samenvoegen c={c} alle={categorieen} onKlaar={() => setOpen(null)} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

export function CategorieenPage() {
  const q = useCategorieVoorstel();
  const opties = useOpties();
  const klaar = q.data?.klaar === true;
  return (
    <>
      <PageHeader
        naam="Categorieën"
        sub={klaar ? 'Je categorieën per groep.' : 'Het opschoonvoorstel: minder, duidelijkere categorieën.'}
      />
      <p className="m-0 -mt-4 mb-5 text-small">
        <Link to="/instellingen" className={LINKKNOP}>
          ‹ Instellingen
        </Link>
      </p>
      {q.data && klaar && opties.data ? (
        <>
          <Toevoegen categorieen={opties.data.categorieen} />
          <Huidig categorieen={opties.data.categorieen} />
        </>
      ) : q.data && !klaar ? (
        <>
          <Gevolgen v={q.data} />
          <Voorstel v={q.data} />
        </>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Het voorstel kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Card aria-busy="true">
          <span role="status" className="sr-only">
            Voorstel laden…
          </span>
          <Skelet className="h-96 w-full" />
        </Card>
      )}
    </>
  );
}
