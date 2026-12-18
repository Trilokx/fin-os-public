import type { Indeling, RekeningRol } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, IconButton, LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { bewaarIndeling } from '../../lib/api';
import { SLEUTELS, useIndeling } from '../../lib/queries';

type Rij = Indeling['rekeningen'][number];

const ROLLEN: ReadonlyArray<{ rol: RekeningRol; titel: string; uitleg: string; volgorde: boolean }> = [
  { rol: 'betalen', titel: 'Betalen', uitleg: 'Telt mee als geld op rekeningen.', volgorde: true },
  {
    rol: 'sparen',
    titel: 'Spaarpotten',
    uitleg: 'Telt mee als geld op rekeningen; doelen kunnen eraan hangen.',
    volgorde: true,
  },
  {
    rol: 'kaart',
    titel: 'Creditcard',
    uitleg: 'Eén rekening: telt mee als geld op rekeningen, meestal negatief.',
    volgorde: false,
  },
  {
    rol: 'automatisch',
    titel: 'Automatisch',
    uitleg:
      'Buiten budget: pensioen en beleggen bij een positief saldo, schuld bij een negatief. Binnen budget: overig, met een melding.',
    volgorde: false,
  },
  {
    rol: 'verborgen',
    titel: 'Verborgen',
    uitleg:
      'Alleen als bron (zoals PayPal voor winkelnamen); telt niet mee in je vermogen en staat niet in de lijsten.',
    volgorde: false,
  },
];
const ROLNAAM: Record<RekeningRol, string> = {
  betalen: 'Betalen',
  sparen: 'Spaarpot',
  kaart: 'Creditcard',
  automatisch: 'Automatisch',
  verborgen: 'Verborgen',
};

function Bewerken({ data }: { data: Indeling }) {
  const client = useQueryClient();
  const [rijen, setRijen] = useState<Rij[]>(data.rekeningen);
  const veranderd =
    JSON.stringify(rijen.map((r) => [r.id, r.rol])) !== JSON.stringify(data.rekeningen.map((r) => [r.id, r.rol]));
  const bewaar = useMutation({
    mutationFn: bewaarIndeling,
    onSuccess: (nieuw) => {
      client.setQueryData(SLEUTELS.indeling, nieuw);
      setRijen(nieuw.rekeningen);
      toon('Indeling bewaard. Vermogen, lijsten en controles rekenen er meteen mee.');
      // Alles wat op de indeling steunt opnieuw ophalen.
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'indeling' });
    },
    onError: (fout) => toon(`Bewaren mislukt. ${fout.message}`),
  });

  const zetRol = (id: string, rol: RekeningRol) =>
    setRijen((huidig) => {
      // Er is één creditcard: kies je een andere, dan wordt de vorige automatisch.
      const lijst = huidig.map((r) =>
        rol === 'kaart' && r.rol === 'kaart' ? { ...r, rol: 'automatisch' as const } : r,
      );
      const rij = lijst.find((r) => r.id === id);
      if (!rij) return huidig;
      // Naar het eind van de nieuwe groep.
      return [...lijst.filter((r) => r.id !== id), { ...rij, rol }];
    });
  const verplaats = (id: string, stap: -1 | 1) =>
    setRijen((huidig) => {
      const rij = huidig.find((r) => r.id === id);
      if (!rij) return huidig;
      const groep = huidig.filter((r) => r.rol === rij.rol);
      const i = groep.findIndex((r) => r.id === id);
      const ander = groep[i + stap];
      if (!ander) return huidig;
      return huidig.map((r) => (r.id === id ? ander : r.id === ander.id ? rij : r));
    });

  return (
    <>
      {ROLLEN.map(({ rol, titel, uitleg, volgorde }) => {
        const groep = rijen.filter((r) => r.rol === rol);
        return (
          <Card key={rol} aria-labelledby={`rol-${rol}`} className="mb-5">
            <CardHeader id={`rol-${rol}`} titel={titel} sub={uitleg} />
            {groep.length === 0 ? (
              <p className="m-0 text-small text-ink-3">Geen rekeningen.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {groep.map((r, i) => (
                  <li
                    key={r.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 border-t border-line py-2.5 first:border-t-0 telefoon:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="min-w-0">
                      <p className="m-0 truncate text-[14px] font-[560]">{r.naam}</p>
                      <p className="m-0 text-small text-ink-3">
                        {r.buitenBudget ? 'Buiten budget · ' : ''}
                        <Amount centen={r.saldo} opties={{ dec: false }} />
                      </p>
                    </div>
                    <select
                      aria-label={`Rol van ${r.naam}`}
                      className="h-9 rounded-lg border border-line-strong bg-surface px-2.5 text-body outline-none focus:border-ink"
                      value={r.rol}
                      onChange={(e) => zetRol(r.id, e.target.value as RekeningRol)}
                    >
                      {ROLLEN.map((x) => (
                        <option key={x.rol} value={x.rol}>
                          {ROLNAAM[x.rol]}
                        </option>
                      ))}
                    </select>
                    {volgorde ? (
                      <span className="flex gap-1 telefoon:col-span-2 telefoon:justify-end">
                        <IconButton
                          icoon="omhoog"
                          maat="sm"
                          label={`${r.naam} omhoog`}
                          disabled={i === 0}
                          onClick={() => verplaats(r.id, -1)}
                        />
                        <IconButton
                          icoon="down"
                          maat="sm"
                          label={`${r.naam} omlaag`}
                          disabled={i === groep.length - 1}
                          onClick={() => verplaats(r.id, 1)}
                        />
                      </span>
                    ) : (
                      <span className="telefoon:hidden" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-bg px-1 py-3 telefoon:bottom-[64px]">
        {veranderd ? <span className="mr-auto text-small text-ink-3">Nog niet bewaard.</span> : null}
        <Button disabled={!veranderd || bewaar.isPending} onClick={() => setRijen(data.rekeningen)}>
          Herstel
        </Button>
        <Button
          variant="primair"
          disabled={!veranderd || bewaar.isPending}
          onClick={() => {
            const ids = (rol: RekeningRol) => rijen.filter((r) => r.rol === rol).map((r) => r.id);
            bewaar.mutate({
              betalen: ids('betalen'),
              potten: ids('sparen'),
              kaart: ids('kaart')[0] ?? null,
              verborgen: ids('verborgen'),
            });
          }}
        >
          {bewaar.isPending ? 'Bezig…' : 'Bewaar indeling'}
        </Button>
      </div>
    </>
  );
}

export function IndelingPage() {
  const q = useIndeling();
  return (
    <>
      <PageHeader naam="Rekeningen indelen" sub="Welke rekening waar hoort, en in welke volgorde." />
      <p className="m-0 -mt-4 mb-5 text-small">
        <Link to="/instellingen" className={LINKKNOP}>
          ‹ Instellingen
        </Link>
      </p>
      {q.data ? (
        <>
          <p className="m-0 mb-5 max-w-[680px] text-small text-ink-3">
            Bewaard in de app, niet in Actual. Een andere naam in Actual verschuift niets: de indeling hoort bij de
            rekening zelf.
            {q.data.bron === 'standaard' ? ' Je ziet nu de standaardindeling; bewaren maakt haar van jou.' : ''}
          </p>
          <Bewerken key={JSON.stringify(q.data)} data={q.data} />
        </>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De indeling kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Card aria-busy="true">
          <span role="status" className="sr-only">
            Indeling laden…
          </span>
          <Skelet className="h-96 w-full" />
        </Card>
      )}
    </>
  );
}
