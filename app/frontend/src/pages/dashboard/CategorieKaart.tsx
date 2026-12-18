import type { Dashboard } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { Amount } from '../../components/ui/Amount';
import { IconButton, LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Tooltip } from '../../components/ui/Overlays';
import { LegeToestand } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';
import { bedragTekst, euro, hoofdletter, maandNaam, meervoud } from '../../lib/format';

/** Waar dit deel van het bereik in procenten staat, nooit buiten de balk. */
const procent = (deel: number, totaal: number) => `${Math.max(0, Math.min(100, (deel / totaal) * 100))}%`;

/**
 * De grootste uitgaven van deze maand per categorie, elk naast wat je in een
 * gewone maand tot dezelfde dag uitgaf (het streepje op de balk). Vergelijken
 * tot dezelfde dag is eerlijk: op de tiende naast een hele maand kijken laat
 * elke categorie laag lijken.
 */
export function CategorieKaart({ data, className }: { data: Dashboard; className?: string }) {
  const { maand, gemiddeldeMaanden, rijen, overig } = data.categorieen;
  const [tabel, setTabel] = useState(false);
  const naam = maandNaam(maand).split(' ')[0] ?? '';
  const vergelijken = gemiddeldeMaanden > 0;
  const hoogste = Math.max(1, ...rijen.map((r) => Math.max(r.dezeMaand, r.gemiddeld ?? 0)));
  const zonder = data.teBeoordelen.aantal;

  return (
    <Card aria-labelledby="kaart-categorieen" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-categorieen"
        titel="Waar het heen gaat"
        sub={
          vergelijken
            ? `${hoofdletter(naam)} tot nu toe per categorie, tegenover een gewone maand tot dezelfde dag`
            : `${hoofdletter(naam)} tot nu toe per categorie`
        }
        acties={
          rijen.length > 0 ? (
            <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
              <IconButton
                icoon="filter"
                maat="sm"
                label="Toon als tabel"
                aria-pressed={tabel}
                onClick={() => setTabel((t) => !t)}
              />
            </Tooltip>
          ) : null
        }
      />
      {rijen.length === 0 ? (
        <LegeToestand
          icoon="bars"
          titel="Nog geen uitgaven deze maand"
          tekst="Zodra er uitgaven met een categorie zijn, zie je hier waar je geld heen gaat."
        />
      ) : tabel ? (
        <GrafiekTabel
          label={`Uitgaven per categorie in ${naam}`}
          kolommen={[
            { kop: 'Categorie' },
            { kop: 'Deze maand', rechts: true },
            ...(vergelijken
              ? [
                  {
                    kop: `Gemiddeld tot dezelfde dag (${meervoud(gemiddeldeMaanden, 'maand', 'maanden')})`,
                    rechts: true,
                  },
                ]
              : []),
          ]}
          rijen={[
            ...rijen.map((r) => [
              r.naam,
              <Amount key="nu" centen={r.dezeMaand} />,
              ...(vergelijken ? [r.gemiddeld === null ? '—' : <Amount key="gem" centen={r.gemiddeld} />] : []),
            ]),
            ...(overig !== 0
              ? [['Overig', <Amount key="overig" centen={overig} />, ...(vergelijken ? ['—'] : [])]]
              : []),
          ]}
          className="max-h-[320px]"
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {rijen.map((r) => (
            <li key={r.id}>
              <Link
                to="/transacties"
                search={{ categorie: [r.id], van: `${maand}-01`, tot: data.meta.vandaag }}
                aria-label={`${r.naam}: ${bedragTekst(r.dezeMaand)} deze maand${r.gemiddeld === null ? '' : `, gemiddeld ${bedragTekst(r.gemiddeld)} tot dezelfde dag`}. Toon de transacties`}
                className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1.5 rounded-xl px-2 py-1 transition-colors hover:bg-hover"
              >
                <span className="truncate text-[13.5px] font-[560]" aria-hidden="true">
                  {r.naam}
                  {r.groep ? <span className="ml-2 text-small font-normal text-ink-3">{r.groep}</span> : null}
                </span>
                <span className="text-right" aria-hidden="true">
                  <Amount centen={r.dezeMaand} opties={{ dec: false }} className="text-[13.5px] font-semibold" />
                  {r.gemiddeld === null ? null : (
                    <span className="ml-2 text-small text-ink-3">gem. {euro(r.gemiddeld, { dec: false })}</span>
                  )}
                </span>
                <span aria-hidden="true" className="relative col-span-2 h-1.5 rounded-full bg-hover">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-out"
                    style={{ width: procent(Math.max(r.dezeMaand, 0), hoogste) }}
                  />
                  {r.gemiddeld === null ? null : (
                    <span
                      className="absolute -top-[3px] -bottom-[3px] w-[2px] -translate-x-1/2 rounded-full bg-ink-2"
                      style={{ left: procent(r.gemiddeld, hoogste) }}
                    />
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rijen.length > 0 && !tabel && overig !== 0 ? (
        <p className="m-0 mt-4 text-small text-ink-3">
          Verder <Amount centen={overig} opties={{ dec: false }} className="font-medium text-ink-2" /> aan kleinere
          categorieën.
        </p>
      ) : null}
      {zonder > 0 ? (
        <p className="m-0 mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-small text-ink-3">
          <span>
            {meervoud(zonder, 'transactie', 'transacties')} nog te beoordelen: zonder categorie of op "Te beoordelen".
          </span>
          <LinkKnop to="/nakijken">Nakijken</LinkKnop>
        </p>
      ) : null}
    </Card>
  );
}
