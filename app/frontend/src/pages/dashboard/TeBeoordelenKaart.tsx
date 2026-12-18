import type { Dashboard } from '@finos/shared';
import { useNavigate } from '@tanstack/react-router';
import { LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { LegeToestand } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { meervoud } from '../../lib/format';
import { useIndelen } from '../../lib/indelen';
import { useOpties } from '../../lib/queries';
import { CategorieKnop } from '../transacties/CategorieKnop';
import { TransactieRegel } from '../transacties/TransactieRegel';

/**
 * Transacties die nog een categorie nodig hebben. Ze tellen niet mee in de
 * cijfers tot ze er een hebben, dus dit is de kortste weg naar cijfers die
 * kloppen.
 */
export function TeBeoordelenKaart({ data, className }: { data: Dashboard; className?: string }) {
  const { aantal, recent } = data.teBeoordelen;
  const navigate = useNavigate();
  const indelen = useIndelen();
  const categorieen = useOpties().data?.categorieen;

  return (
    <Card aria-labelledby="kaart-beoordelen" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-beoordelen"
        titel="Te beoordelen"
        sub={aantal > 0 ? 'Zonder categorie of op "Te beoordelen"' : undefined}
        acties={aantal > 0 ? <LinkKnop to="/nakijken">Alle {aantal}</LinkKnop> : null}
      />
      {aantal === 0 ? (
        <LegeToestand
          icoon="check"
          titel="Alles is ingedeeld"
          tekst="Er is niets dat op een categorie wacht. Nieuwe twijfelgevallen verschijnen hier vanzelf."
        />
      ) : (
        <>
          <ul aria-label="Te beoordelen transacties" className="-mx-2 -mb-1 m-0 list-none p-0">
            {recent.map((t) => (
              <li key={t.id}>
                <TransactieRegel
                  t={t}
                  compact
                  onOpen={() => void navigate({ to: '/transacties', search: { open: t.id } })}
                  {...(categorieen
                    ? {
                        categorie: (
                          <CategorieKnop t={t} categorieen={categorieen} onKies={(rij, c) => indelen([rij.id], c)} />
                        ),
                      }
                    : {})}
                />
              </li>
            ))}
          </ul>
          {aantal > recent.length ? (
            <p className="m-0 mt-3 border-t border-line pt-3 text-small text-ink-3">
              En nog {meervoud(aantal - recent.length, 'transactie', 'transacties')} van de laatste drie maanden.
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
