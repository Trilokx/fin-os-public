import type { Doelen } from '@finos/shared';
import { LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Skelet } from '../../components/ui/Toestanden';
import { euro, korteDatum } from '../../lib/format';
import { useDoelen, useTerugkerend } from '../../lib/queries';
import { KomendLijst } from '../terugkerend/TerugkerendPage';

/** Zoveel dagen vooruit kijkt de agenda naar deadlines van doelen. */
const DEADLINE_DAGEN = 90;

function plusDagen(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Doelen met een deadline binnen drie maanden die nog niet gehaald zijn, de eerste eerst. */
function Deadlines({ doelen, vandaag }: { doelen: Doelen; vandaag: string }) {
  const grens = plusDagen(vandaag, DEADLINE_DAGEN);
  const lijst = doelen.doelen
    .filter((d) => d.deadline && d.deadline >= vandaag && d.deadline <= grens && (d.resterend ?? 1) > 0)
    .sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? ''));
  if (lijst.length === 0) return null;
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="m-0 mb-1 text-small font-medium text-ink-2">Deadlines</p>
      <ul className="m-0 list-none p-0">
        {lijst.map((d) => (
          <li key={d.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13.5px]">
            <span className="min-w-0 truncate">
              <span className="text-ink-3">{korteDatum(d.deadline ?? '')}</span> · {d.naam}
            </span>
            {d.resterend !== null ? (
              <span className="num flex-none text-small text-ink-3">nog {euro(d.resterend, { dec: false })}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** De agenda: vaste lasten en inkomsten van de komende twee weken, en deadlines van doelen. */
export function KomendKaart({ className }: { className?: string }) {
  const q = useTerugkerend();
  const doelen = useDoelen();
  return (
    <Card aria-labelledby="kaart-komend-dashboard" className={className}>
      <CardHeader
        id="kaart-komend-dashboard"
        titel="Agenda"
        sub="Betalingen de komende twee weken, en deadlines van doelen"
        acties={<LinkKnop to="/terugkerend">Alles</LinkKnop>}
      />
      {q.data ? (
        <>
          <KomendLijst t={q.data} dagen={14} max={6} />
          {doelen.data ? <Deadlines doelen={doelen.data} vandaag={q.data.vandaag} /> : null}
        </>
      ) : q.isError ? (
        <p className="m-0 text-small text-ink-3">Kon de agenda niet laden.</p>
      ) : (
        <Skelet className="h-32 w-full" />
      )}
    </Card>
  );
}
