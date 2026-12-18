import type { PeriodeSleutel, SaldoPunt, Verloop } from '@finos/shared';
import { type ReactNode, useMemo, useState } from 'react';
import { cx } from '../../lib/cx';
import { euro, korteDatum, langeDatum } from '../../lib/format';
import { usePrivacy } from '../../lib/weergave';
import { Amount, Delta, KeyFigure } from '../ui/Amount';
import { IconButton } from '../ui/Buttons';
import { Card, CardHeader } from '../ui/Card';
import { Tooltip } from '../ui/Overlays';
import { Segmented } from '../ui/Segmented';
import { Grafiek } from './Grafiek';
import { GrafiekTabel } from './GrafiekTabel';
import { useKleuren, weinigBeweging } from './kleuren';
import { geldVerloopOptie } from './opties';

const PERIODEN = [
  { waarde: '1M', label: '1M', aria: '1 maand' },
  { waarde: '3M', label: '3M', aria: '3 maanden' },
  { waarde: '6M', label: '6M', aria: '6 maanden' },
  { waarde: '1J', label: '1J', aria: '1 jaar' },
] as const;

/**
 * Welke punten in de tabelweergave komen: bij een lange periode het einde van
 * elke maand, bij een korte elke week. Altijd het eerste en het laatste punt.
 * Alleen een keuze uit wat de server stuurde, geen berekening.
 */
export function tabelPunten(punten: readonly SaldoPunt[]): SaldoPunt[] {
  const laatste = punten.length - 1;
  return punten.filter((p, i) => {
    if (i === 0 || i === laatste) return true;
    if (punten.length <= 45) return (laatste - i) % 7 === 0;
    return punten[i + 1]?.d.slice(0, 7) !== p.d.slice(0, 7);
  });
}

interface Props {
  /** Het id van de titel, voor `aria-labelledby`. */
  id: string;
  titel: string;
  verloop: Verloop;
  /** Wat het bedrag is, in een zin: "Geld op je rekeningen"; voor schermlezers en de tabel. */
  omschrijving: string;
  /** Kolomkop van het bedrag in de tabelweergave en naam van de reeks in de tooltip. */
  reeksNaam: string;
  /** Eerst gekozen periode. */
  periode?: PeriodeSleutel;
  /** Extra bedieningselementen in de kop, links van de periodekeuze (bijvoorbeeld een keuze van reeks). */
  keuze?: ReactNode;
  /** Uitleg onder het getal, bijvoorbeeld vanaf wanneer de geschiedenis bekend is. */
  voet?: ReactNode;
  className?: string;
}

/**
 * Het verloop van een saldo: groot getal, verandering over de gekozen periode,
 * grafiek of tabel. Eén onderdeel voor geld op rekeningen, nettovermogen en
 * het saldo van één rekening; alle cijfers komen van de server.
 */
export function VerloopKaart({
  id,
  titel,
  verloop,
  omschrijving,
  reeksNaam,
  periode: begin = '3M',
  keuze,
  voet,
  className,
}: Props) {
  const [sleutel, setSleutel] = useState<PeriodeSleutel>(begin);
  const [tabel, setTabel] = useState(false);
  const k = useKleuren();
  const { verborgen } = usePrivacy();
  const periode = verloop.perioden.find((p) => p.sleutel === sleutel) ?? verloop.perioden[0];
  const punten = useMemo(() => (periode ? verloop.punten.filter((p) => p.d >= periode.vanaf) : []), [verloop, periode]);
  const optie = useMemo(
    () => geldVerloopOptie({ data: punten, k, verberg: verborgen, stil: weinigBeweging(), naam: reeksNaam }),
    [punten, k, verborgen, reeksNaam],
  );

  return (
    <Card aria-labelledby={id} className={cx('flex flex-col', className)}>
      <CardHeader
        id={id}
        stijl="label"
        titel={titel}
        acties={
          <>
            {keuze}
            <Segmented
              label="Periode"
              waarde={sleutel}
              onChange={setSleutel}
              opties={PERIODEN.map((p) => ({ waarde: p.waarde, label: p.label, aria: p.aria }))}
            />
            <Tooltip label={tabel ? 'Toon als grafiek' : 'Toon als tabel'}>
              <IconButton
                icoon="filter"
                maat="sm"
                label="Toon als tabel"
                aria-pressed={tabel}
                onClick={() => setTabel((t) => !t)}
              />
            </Tooltip>
          </>
        }
      />
      {periode ? (
        <>
          <KeyFigure centen={verloop.nu} />
          <div className="mt-3.5 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Delta centen={periode.verschil}>
              {euro(periode.verschil, { dec: false, plus: true })} sinds {korteDatum(periode.vanaf)}
            </Delta>
            {voet ? <span className="text-small text-ink-3">{voet}</span> : null}
          </div>
          {tabel ? (
            <GrafiekTabel
              label={`${omschrijving} sinds ${langeDatum(periode.vanaf)}`}
              kolommen={[{ kop: 'Datum' }, { kop: reeksNaam, rechts: true }]}
              rijen={tabelPunten(punten).map((p) => [langeDatum(p.d), <Amount key={p.d} centen={p.v} />])}
              className="mt-3 max-h-[320px]"
            />
          ) : (
            <Grafiek
              className="mt-2 flex-1"
              hoogte={230}
              optie={optie}
              label={`${omschrijving}, sinds ${langeDatum(periode.vanaf)}: van ${euro(periode.begin, { dec: false })} naar ${euro(periode.eind, { dec: false })}`}
            />
          )}
        </>
      ) : null}
    </Card>
  );
}
