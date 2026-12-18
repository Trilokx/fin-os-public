import type { Dashboard } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Grafiek } from '../../components/charts/Grafiek';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { useKleuren, weinigBeweging } from '../../components/charts/kleuren';
import { Legenda } from '../../components/charts/Legenda';
import { tempoOptie } from '../../components/charts/opties';
import { Icon } from '../../components/icons/Icon';
import { Amount } from '../../components/ui/Amount';
import { IconButton } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { EenmaligNoot } from '../../components/ui/EenmaligNoot';
import { Tooltip } from '../../components/ui/Overlays';
import { cx } from '../../lib/cx';
import { euro, hoofdletter, maandNaam } from '../../lib/format';
import { usePrivacy } from '../../lib/weergave';

const TEGEL = 'rounded-tile border border-line bg-surface-2 px-3.5 py-3';

/** Een getal van deze maand; met `naar` klik je door naar precies die transacties. */
function Tegel({
  label,
  children,
  naar,
}: {
  label: string;
  children: React.ReactNode;
  naar?: { soort: 'in' | 'uit'; van: string; tot: string };
}) {
  const inhoud = (
    <>
      <div className="flex items-center justify-between text-small font-medium text-ink-2">
        {label}
        {naar ? <Icon naam="right" maat={13} className="text-ink-3" aria-hidden="true" /> : null}
      </div>
      <div className="mt-1 text-[19px] font-semibold tracking-[-0.02em]">{children}</div>
    </>
  );
  if (!naar) return <div className={TEGEL}>{inhoud}</div>;
  return (
    <Link
      to="/transacties"
      search={{ soort: [naar.soort], van: naar.van, tot: naar.tot }}
      aria-label={`${label}: toon de transacties`}
      className={cx(TEGEL, 'block transition-colors hover:bg-hover')}
    >
      {inhoud}
    </Link>
  );
}

export function MaandKaart({ data, className }: { data: Dashboard; className?: string }) {
  const { maand, inkomen, uitgaven, over, tempo } = data.dezeMaand;
  const [tabel, setTabel] = useState(false);
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const optie = useMemo(
    () => tempoOptie({ tempo, maand, inkomen, k, verberg: verborgen, stil: weinigBeweging() }),
    [tempo, maand, inkomen, k, verborgen],
  );
  const naam = maandNaam(maand).split(' ')[0] ?? '';
  const gemiddeldeNaam = `Gemiddelde van ${tempo.gemiddeldeMaanden === 1 ? '1 maand' : `${tempo.gemiddeldeMaanden} maanden`}`;

  return (
    <Card aria-labelledby="kaart-maand" className={cx('flex flex-col', className)}>
      <CardHeader
        id="kaart-maand"
        titel={`${hoofdletter(naam)} tot nu toe`}
        sub={
          tempo.gemiddelde
            ? `Uitgaven per dag, cumulatief, tegenover het gemiddelde van de ${tempo.gemiddeldeMaanden === 1 ? 'maand' : `${tempo.gemiddeldeMaanden} maanden`} ervoor`
            : 'Uitgaven per dag, cumulatief'
        }
        acties={
          <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
            <IconButton
              icoon="filter"
              maat="sm"
              label="Toon als tabel"
              aria-pressed={tabel}
              onClick={() => setTabel((t) => !t)}
            />
          </Tooltip>
        }
      />
      <div className="mb-3.5 grid grid-cols-3 gap-3 telefoon:grid-cols-1">
        <Tegel label="Binnen" naar={{ soort: 'in', van: `${maand}-01`, tot: data.meta.vandaag }}>
          <Amount centen={inkomen} opties={{ dec: false }} />
        </Tegel>
        <Tegel label="Uitgegeven" naar={{ soort: 'uit', van: `${maand}-01`, tot: data.meta.vandaag }}>
          <Amount centen={uitgaven} opties={{ dec: false }} />
        </Tegel>
        <Tegel label="Over">
          <Amount centen={over} opties={{ dec: false, plus: true }} toon={over > 0 ? 'positief' : 'geen'} />
        </Tegel>
      </div>
      {tabel ? (
        <GrafiekTabel
          label={`Cumulatieve uitgaven per dag in ${naam}`}
          kolommen={[
            { kop: 'Dag' },
            { kop: 'Deze maand', rechts: true },
            ...(tempo.gemiddelde ? [{ kop: gemiddeldeNaam, rechts: true }] : []),
          ]}
          rijen={tempo.dezeMaand.map((v, i) => [
            `${i + 1} ${naam}`,
            <Amount key="nu" centen={v} opties={{ dec: false }} />,
            ...(tempo.gemiddelde
              ? [
                  tempo.gemiddelde[i] === undefined ? (
                    '—'
                  ) : (
                    <Amount key="gem" centen={tempo.gemiddelde[i]} opties={{ dec: false }} />
                  ),
                ]
              : []),
          ])}
          className="max-h-[320px]"
        />
      ) : (
        <>
          <Legenda
            items={[
              { label: 'Deze maand', kleur: k.out, lijn: true },
              ...(tempo.gemiddelde ? [{ label: gemiddeldeNaam, kleur: k.n2, lijn: true }] : []),
              ...(inkomen > 0 ? [{ label: 'Inkomen', kleur: k.in, lijn: true }] : []),
            ]}
          />
          <Grafiek
            className="flex-1"
            hoogte={240}
            optie={optie}
            label={`Cumulatieve uitgaven in ${naam}: ${euro(uitgaven, { dec: false })} tot nu toe`}
          />
        </>
      )}
      {tempo.gemiddelde ? <EenmaligNoot aantal={tempo.eenmalig} className="mt-3" /> : null}
    </Card>
  );
}
