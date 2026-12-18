import type { Budget, BudgetCel } from '@finos/shared';
import { Fragment, useState } from 'react';
import { Amount } from '../../components/ui/Amount';
import { LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { cx } from '../../lib/cx';
import { euro, maandNaam, meervoud } from '../../lib/format';
import { LAAG_NAAM } from './labels';

/** Hoe ver de balk loopt: besteed tegenover begroot, alleen voor de weergave. */
const breedte = (c: BudgetCel) =>
  c.begroot && c.begroot > 0 ? `${Math.max(0, Math.min(100, (c.besteed / c.begroot) * 100))}%` : '0%';

/** Eén cel: besteed, en als er een plan is ook begroot, een balk en wat er over is. */
function Cel({ c, lopend, nadruk = false }: { c: BudgetCel; lopend: boolean; nadruk?: boolean }) {
  const teVeel = c.over !== null && c.over < 0;
  return (
    <div className="min-w-[132px]">
      <div className="flex items-baseline justify-end gap-1.5">
        <Amount centen={c.besteed} opties={{ dec: false }} className={cx(nadruk && 'font-semibold')} />
        {c.begroot === null ? (
          <span className="text-micro text-ink-3">geen plan</span>
        ) : (
          <span className="text-micro text-ink-3">van {euro(c.begroot, { dec: false })}</span>
        )}
      </div>
      {c.begroot !== null ? (
        <>
          <div aria-hidden="true" className="mt-1 h-1 rounded-full bg-hover">
            <div
              className={cx('h-full rounded-full', teVeel ? 'bg-out' : lopend ? 'bg-ink-3' : 'bg-in')}
              style={{ width: breedte(c) }}
            />
          </div>
          {c.over !== null && c.over !== 0 ? (
            <p className={cx('m-0 mt-0.5 text-right text-micro', teVeel ? 'text-out-ink' : 'text-ink-3')}>
              {teVeel ? `${euro(-c.over, { dec: false })} te veel` : `${euro(c.over, { dec: false })} over`}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Begroot tegenover besteed, per laag, groep en categorie, voor 1 tot 5 maanden naast elkaar. */
export function Maanden({ b }: { b: Budget }) {
  const [alles, setAlles] = useState(false);
  const telt = (cellen: readonly BudgetCel[]) => cellen.some((c) => c.besteed !== 0 || (c.begroot ?? 0) !== 0);
  const verborgen = b.lagen
    .flatMap((l) => l.groepen.flatMap((g) => g.categorieen))
    .filter((c) => !telt(c.cellen)).length;
  const kolommen = b.maanden.length;
  return (
    <Card aria-labelledby="kaart-maanden" className="col-span-12">
      <CardHeader
        id="kaart-maanden"
        titel="Begroot en besteed"
        sub={
          b.maanden.some((m) => !m.plan)
            ? `Vóór ${maandNaam(b.planStart)} was er geen echt plan: daar zie je alleen wat er gebeurde.`
            : 'Per laag, groep en categorie.'
        }
      />
      {/* Op een smal scherm schuift de tabel zijwaarts; met Tab bereikbaar zodat ook het toetsenbord kan scrollen (WCAG 2.1.1). */}
      <section
        // biome-ignore lint/a11y/noNoninteractiveTabindex: een scrollbaar gebied moet met het toetsenbord bereikbaar zijn.
        tabIndex={0}
        aria-label="Tabel begroot en besteed; schuif zijwaarts op een smal scherm"
        className="-mx-2 overflow-x-auto rounded-lg"
      >
        <table className="w-full border-collapse text-small">
          <caption className="sr-only">Begroot en besteed per categorie, per maand</caption>
          <thead>
            <tr>
              <th scope="col" className="px-2 pb-2 text-left text-micro font-medium text-ink-3">
                Categorie
              </th>
              {b.maanden.map((m) => (
                <th key={m.maand} scope="col" className="px-2 pb-2 text-right text-micro font-medium text-ink-3">
                  {maandNaam(m.maand)}
                  {m.lopend ? ' (lopend)' : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.lagen.map((l) => (
              <Fragment key={l.laag}>
                <tr className="border-t-2 border-line-strong">
                  <th scope="rowgroup" className="px-2 pt-3 pb-2 text-left text-[14px] font-semibold">
                    {LAAG_NAAM[l.laag]}
                  </th>
                  {l.totaal.map((c, i) => (
                    <td key={b.maanden[i]?.maand} className="px-2 pt-3 pb-2 align-top">
                      <Cel c={c} lopend={Boolean(b.maanden[i]?.lopend)} nadruk />
                    </td>
                  ))}
                </tr>
                {l.groepen.flatMap((g) =>
                  g.categorieen
                    .filter((c) => alles || telt(c.cellen))
                    .map((c) => (
                      <tr key={c.id} className="border-t border-line">
                        <th scope="row" className="px-2 py-2 text-left align-top font-normal">
                          <span className="block text-[13.5px] font-[540]">{c.naam}</span>
                          <span className="text-micro text-ink-3">{g.groep}</span>
                        </th>
                        {c.cellen.map((cel, i) => (
                          <td key={b.maanden[i]?.maand} className="px-2 py-2 align-top">
                            <Cel c={cel} lopend={Boolean(b.maanden[i]?.lopend)} />
                          </td>
                        ))}
                      </tr>
                    )),
                )}
              </Fragment>
            ))}
            <tr className="border-t-2 border-line-strong">
              <th scope="row" className="px-2 pt-3 text-left text-[14px] font-semibold">
                Alle uitgaven
              </th>
              {b.uitgaven.map((c, i) => (
                <td key={b.maanden[i]?.maand} className="px-2 pt-3 align-top">
                  <Cel c={c} lopend={Boolean(b.maanden[i]?.lopend)} nadruk />
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="px-2 pt-2 text-left text-[13.5px] font-[540]">
                Inkomen
              </th>
              {b.inkomen.map((x, i) => (
                <td key={b.maanden[i]?.maand} className="px-2 pt-2 text-right">
                  <Amount centen={x.ontvangen} opties={{ dec: false }} toon="auto" />
                  {x.begroot !== null ? (
                    <span className="ml-1.5 text-micro text-ink-3">van {euro(x.begroot, { dec: false })}</span>
                  ) : null}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </section>
      {verborgen > 0 ? (
        <button type="button" className={cx(LINKKNOP, 'mt-3')} onClick={() => setAlles((a) => !a)}>
          {alles
            ? 'Toon alleen wat er speelt'
            : `Toon ook ${meervoud(verborgen, 'categorie', 'categorieën')} zonder bedragen in ${kolommen === 1 ? 'deze maand' : 'deze maanden'}`}
        </button>
      ) : null}
    </Card>
  );
}
