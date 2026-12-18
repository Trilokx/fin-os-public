import type { Dashboard } from '@finos/shared';
import { useMemo, useState } from 'react';
import { Grafiek } from '../../components/charts/Grafiek';
import { GrafiekTabel } from '../../components/charts/GrafiekTabel';
import { useKleuren, weinigBeweging } from '../../components/charts/kleuren';
import { Legenda } from '../../components/charts/Legenda';
import { kasstroomOptie } from '../../components/charts/opties';
import { Amount } from '../../components/ui/Amount';
import { IconButton, LinkKnop } from '../../components/ui/Buttons';
import { Card, CardFoot, CardHeader } from '../../components/ui/Card';
import { EenmaligNoot } from '../../components/ui/EenmaligNoot';
import { Tooltip } from '../../components/ui/Overlays';
import { LegeToestand } from '../../components/ui/Toestanden';
import { maandNaam } from '../../lib/format';
import { useMediaQuery, usePrivacy } from '../../lib/weergave';

export function KasstroomKaart({ data, className }: { data: Dashboard; className?: string }) {
  const { maanden, samenvatting } = data.kasstroom;
  const [tabel, setTabel] = useState(false);
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const smal = useMediaQuery('(max-width: 820px)');
  const optie = useMemo(
    () => kasstroomOptie({ maanden, k, verberg: verborgen, stil: weinigBeweging(), smal }),
    [maanden, k, verborgen, smal],
  );

  return (
    <Card aria-labelledby="kaart-kasstroom" className={`flex flex-col ${className ?? ''}`}>
      <CardHeader
        id="kaart-kasstroom"
        titel="Kasstroom"
        sub="Binnen en uit per maand"
        acties={
          maanden.length > 0 ? (
            <span className="flex items-center gap-1">
              <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
                <IconButton
                  icoon="filter"
                  maat="sm"
                  label="Toon als tabel"
                  aria-pressed={tabel}
                  onClick={() => setTabel((t) => !t)}
                />
              </Tooltip>
              <LinkKnop to="/kasstroom">Details</LinkKnop>
            </span>
          ) : null
        }
      />
      {maanden.length === 0 ? (
        <LegeToestand
          icoon="flow"
          titel="Nog geen maanden om te tonen"
          tekst="Zodra er transacties zijn, zie je hier per maand wat er binnenkwam en wat je uitgaf."
        />
      ) : tabel ? (
        <GrafiekTabel
          label="Binnen, uit en over per maand"
          kolommen={[
            { kop: 'Maand' },
            { kop: 'Binnen', rechts: true },
            { kop: 'Uit', rechts: true },
            { kop: 'Over', rechts: true },
          ]}
          rijen={maanden.map((m) => [
            `${maandNaam(m.m)}${m.lopend ? ' (lopend)' : ''}`,
            <Amount key="in" centen={m.in} opties={{ dec: false }} />,
            <Amount key="uit" centen={m.uit} opties={{ dec: false }} />,
            <Amount
              key="over"
              centen={m.over}
              opties={{ dec: false, plus: true }}
              toon={m.over > 0 ? 'positief' : 'geen'}
            />,
          ])}
          className="max-h-[320px] flex-1"
        />
      ) : (
        <>
          <Legenda
            items={[
              { label: 'Binnen', kleur: k.in },
              { label: 'Uit', kleur: k.out },
            ]}
          />
          <Grafiek
            className="flex-1"
            hoogte={240}
            optie={optie}
            label={`Binnen en uit per maand, ${maandNaam(maanden[0]?.m ?? '')} tot ${maandNaam(maanden.at(-1)?.m ?? '')}`}
          />
        </>
      )}
      {samenvatting.gemiddeldOver !== null ? (
        <CardFoot>
          <span>Gemiddeld over per maand</span>
          <b className="num font-semibold">
            <Amount
              centen={samenvatting.gemiddeldOver}
              opties={{ dec: false, plus: true }}
              toon={samenvatting.gemiddeldOver > 0 ? 'positief' : 'geen'}
            />{' '}
            <span className="font-normal text-ink-3">
              · {samenvatting.maandenTekort} van {samenvatting.volleMaanden} maanden tekort
            </span>
          </b>
        </CardFoot>
      ) : null}
      {samenvatting.gemiddeldOver !== null ? <EenmaligNoot aantal={samenvatting.eenmalig} className="mt-2" /> : null}
    </Card>
  );
}
