import { Amount } from '../../components/ui/Amount';
import { Card, CardHeader } from '../../components/ui/Card';
import { cx } from '../../lib/cx';
import { langeDatum, meervoud } from '../../lib/format';
import { useVooruitblik } from '../../lib/queries';

/**
 * Wat er de komende 30 dagen op de betaalrekeningen gebeurt als de vaste posten
 * komen zoals Terugkerend verwacht en de gewone uitgaven doorlopen. Een schatting.
 */
export function VooruitblikKaart({ className }: { className?: string }) {
  const q = useVooruitblik();
  const v = q.data;
  if (!v) return null;
  const b = v.betaal;
  const krap = b.laagste < 0;
  return (
    <Card aria-labelledby="kaart-vooruitblik" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-vooruitblik"
        titel="Vooruitblik: komende 30 dagen"
        sub="Op je betaalrekeningen, als je vaste posten komen zoals verwacht en je gewone uitgaven doorlopen. Een schatting."
      />
      <dl className="m-0 grid grid-cols-3 gap-3 telefoon:grid-cols-1">
        <div className="rounded-tile border border-line bg-surface-2 p-3.5">
          <dt className="text-small text-ink-3">Nu</dt>
          <dd className="m-0 mt-1">
            <Amount centen={b.nu} opties={{ dec: false }} className="text-[18px] font-semibold" />
          </dd>
        </div>
        <div
          className={cx('rounded-tile border p-3.5', krap ? 'border-warn bg-warn-wash' : 'border-line bg-surface-2')}
        >
          <dt className={cx('text-small', krap ? 'text-warn-ink' : 'text-ink-3')}>
            Laagste punt, {langeDatum(b.laagsteOp)}
          </dt>
          <dd className="m-0 mt-1">
            <Amount centen={b.laagste} opties={{ dec: false }} className="text-[18px] font-semibold" />
          </dd>
        </div>
        <div className="rounded-tile border border-line bg-surface-2 p-3.5">
          <dt className="text-small text-ink-3">Over 30 dagen</dt>
          <dd className="m-0 mt-1">
            <Amount centen={b.over30} opties={{ dec: false }} className="text-[18px] font-semibold" />
          </dd>
        </div>
      </dl>
      <p className="m-0 mt-3 text-small text-ink-3">
        Daarin: {meervoud(b.posten, 'vaste post', 'vaste posten')} (
        <Amount centen={b.vastIn} opties={{ dec: false, plus: true }} /> binnen,{' '}
        <Amount centen={-b.vastUit} opties={{ dec: false }} /> eruit) en{' '}
        <Amount centen={-b.gewoneUitgaven} opties={{ dec: false }} /> aan gewone uitgaven.
        {v.gewoneMaand ? (
          <>
            {' '}
            Een gewone maand ({meervoud(v.gewoneMaand.maanden, 'maand', 'maanden')} gemiddeld, zonder eenmalige posten):{' '}
            <Amount centen={v.gewoneMaand.in} opties={{ dec: false }} /> binnen,{' '}
            <Amount centen={v.gewoneMaand.uit} opties={{ dec: false }} /> uit,{' '}
            <Amount centen={v.gewoneMaand.over} opties={{ dec: false, plus: true }} /> over.
          </>
        ) : null}
      </p>
    </Card>
  );
}
