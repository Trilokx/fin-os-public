import type { NakijkItem, NakijkPeriode } from '@finos/shared';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHeader } from '../../components/shell/PageHeader';
import { LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/Segmented';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { langeDatum, meervoud } from '../../lib/format';
import { useIndelen } from '../../lib/indelen';
import { useNakijken, useOpties } from '../../lib/queries';
import { CategorieKnop } from '../transacties/CategorieKnop';
import { TransactieRegel } from '../transacties/TransactieRegel';

function Voorstel({ item }: { item: NakijkItem }) {
  const indelen = useIndelen();
  const v = item.lokaal;
  if (!v) return null;
  return (
    <p className="m-0 -mt-1 mb-2 flex flex-wrap items-center gap-x-2 pl-[52px] text-small text-ink-3 telefoon:pl-2">
      <span>
        Eerder {v.van === 1 ? 'één keer' : `${v.keer} van de ${v.van} keer`} ingedeeld als{' '}
        <span className="font-[560] text-ink-2">{v.categorie}</span>
      </span>
      <button
        type="button"
        className={LINKKNOP}
        aria-label={`Deel ${item.transactie.naam} in als ${v.categorie}`}
        onClick={() => indelen([item.transactie.id], v.categorieId)}
      >
        Neem over
      </button>
    </p>
  );
}

/**
 * Wat nog een categorie nodig heeft: zonder categorie, of op "Te beoordelen".
 * Indelen gaat via het gewone schrijfpad en is ongedaan te maken; wat je
 * indeelt verdwijnt uit de lijst.
 */
export function NakijkenPage() {
  const [periode, setPeriode] = useState<NakijkPeriode>('recent');
  const q = useNakijken(periode);
  const categorieen = useOpties().data?.categorieen;
  const indelen = useIndelen();
  const navigate = useNavigate();
  const n = q.data;
  const metVoorstel = n?.items.filter((i) => i.lokaal).length ?? 0;

  return (
    <>
      <PageHeader
        naam="Nakijken"
        sub="Transacties die nog geen (zekere) categorie hebben. Pas als ze ingedeeld zijn kloppen je cijfers per categorie."
      />
      {n ? (
        <Card aria-labelledby="kaart-nakijken">
          <CardHeader
            id="kaart-nakijken"
            titel={meervoud(n.totaal, 'transactie', 'transacties')}
            sub={
              n.totaal === 0
                ? undefined
                : `${n.sinds ? `Sinds ${langeDatum(n.sinds)}` : 'Alle jaren'}${
                    metVoorstel > 0 ? ` · ${metVoorstel} met een voorstel uit je eigen geschiedenis` : ''
                  }${n.totaal > n.items.length ? ` · de nieuwste ${n.items.length} staan hier` : ''}`
            }
            acties={
              <Segmented<NakijkPeriode>
                label="Periode"
                waarde={periode}
                onChange={setPeriode}
                opties={[
                  { waarde: 'recent', label: 'Laatste 12 maanden' },
                  { waarde: 'alles', label: 'Alles' },
                ]}
              />
            }
          />
          {n.items.length === 0 ? (
            <LegeToestand
              icoon="check"
              titel="Alles is ingedeeld"
              tekst={
                periode === 'recent'
                  ? 'Niets van de laatste twaalf maanden wacht op een categorie. Onder "Alles" staan oudere jaren.'
                  : 'Er wacht niets op een categorie.'
              }
            />
          ) : (
            <ul aria-label="Te beoordelen transacties" className="-mx-2 m-0 list-none p-0">
              {n.items.map((item) => (
                <li key={item.transactie.id}>
                  <TransactieRegel
                    t={item.transactie}
                    metRekening
                    onOpen={(t) => void navigate({ to: '/transacties', search: { open: t.id } })}
                    {...(categorieen
                      ? {
                          categorie: (
                            <CategorieKnop
                              t={item.transactie}
                              categorieen={categorieen}
                              onKies={(rij, c) => indelen([rij.id], c)}
                            />
                          ),
                        }
                      : {})}
                  />
                  <Voorstel item={item} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Nakijken kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Card aria-busy="true">
          <span role="status" className="sr-only">
            Nakijken laden…
          </span>
          <Skelet className="h-72 w-full" />
        </Card>
      )}
    </>
  );
}
