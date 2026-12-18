import type { Dashboard } from '@finos/shared';
import { Samenstelling } from '../../components/charts/Samenstelling';
import { Icon } from '../../components/icons/Icon';
import { Amount, KeyFigure } from '../../components/ui/Amount';
import { LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { langeDatum } from '../../lib/format';

const BEZIT_KLEUREN = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'] as const;
const SCHULD_KLEUREN = ['var(--n1)', 'var(--n2)', 'var(--n3)', 'var(--n4)'] as const;

function Blok({ label, centen, children }: { label: string; centen: number; children: React.ReactNode }) {
  return (
    <div className="[&+&]:mt-[22px]">
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="text-small font-medium text-ink-2">{label}</span>
        <Amount centen={centen} opties={{ dec: false }} className="text-[17px] font-semibold tracking-[-0.02em]" />
      </div>
      {children}
    </div>
  );
}

export function VermogenKaart({ data, className }: { data: Dashboard; className?: string }) {
  const { bezit, schuld, netto, bezitDelen, schuldDelen, buiten } = data.vermogen;
  return (
    <Card aria-labelledby="kaart-vermogen" className={`flex flex-col ${className ?? ''}`}>
      <CardHeader
        id="kaart-vermogen"
        stijl="label"
        titel="Nettovermogen"
        acties={<LinkKnop to="/rekeningen">Rekeningen</LinkKnop>}
      />
      <KeyFigure centen={netto} />
      <p className="m-0 mt-3.5 mb-6 text-body text-ink-3">Bezit min schuld, op {langeDatum(data.meta.vandaag)}.</p>

      <Blok label="Bezit" centen={bezit}>
        <Samenstelling label="Bezit" delen={bezitDelen} totaal={bezit} kleuren={BEZIT_KLEUREN} />
      </Blok>
      <Blok label="Schuld" centen={schuld}>
        {schuld > 0 ? (
          <Samenstelling label="Schuld" delen={schuldDelen} totaal={schuld} kleuren={SCHULD_KLEUREN} />
        ) : (
          <p className="m-0 text-small text-ink-3">Je hebt geen schulden.</p>
        )}
      </Blok>

      {buiten.length > 0 ? (
        <ul className="m-0 mt-auto flex list-none flex-col gap-2 p-0 pt-[22px]">
          {buiten.map((b) => (
            <li key={b.naam} className="flex items-start gap-2.5 text-small text-ink-3">
              <Icon naam="info" maat={16} className="mt-px" />
              <span>
                <b className="font-[550] text-ink-2">{b.naam}</b> <Amount centen={b.waarde} opties={{ dec: false }} />.{' '}
                {b.notitie}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
