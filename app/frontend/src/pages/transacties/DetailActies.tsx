import type { Opties, Transactie } from '@finos/shared';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/Buttons';
import { Schakelaar } from '../../components/ui/Schakelaar';
import { useEenmalig, useMeetellen } from '../../lib/indelen';
import { RegelDialoog } from './RegelDialoog';

interface Props {
  t: Transactie;
  categorieen: Opties['categorieen'];
}

/**
 * Wat je met één transactie kunt doen naast indelen: haar buiten de
 * gemiddelden houden, en een regel maken voor de volgende keren.
 */
export function DetailActies({ t, categorieen }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const eenmalig = useEenmalig();
  const meetellen = useMeetellen();
  const idNiet = useId();
  if (!t.indeelbaar) return null;
  const nietMee = meetellen.isPending ? meetellen.variables?.meetellen === false : t.nietMeetellen;
  return (
    <>
      <div className="mb-3 flex items-start justify-between gap-4 rounded-tile border border-line bg-surface-2 p-3.5">
        <div className="min-w-0">
          <label htmlFor={id} className="block text-[13.5px] font-[560]">
            Telt niet mee in gemiddelden
          </label>
          <p className="m-0 mt-0.5 text-small text-ink-3">
            Voor iets eenmaligs, zoals een verhuizing. Het telt wel mee in wat je uitgaf. Staat in Actual als #eenmalig
            in de notitie.
          </p>
        </div>
        <Schakelaar
          id={id}
          aan={eenmalig.isPending ? (eenmalig.variables?.eenmalig ?? t.eenmalig) : t.eenmalig}
          disabled={eenmalig.isPending}
          onChange={(aan) => eenmalig.mutate({ ids: [t.id], eenmalig: aan })}
        />
      </div>
      <div className="mb-3 flex items-start justify-between gap-4 rounded-tile border border-line bg-surface-2 p-3.5">
        <div className="min-w-0">
          <label htmlFor={idNiet} className="block text-[13.5px] font-[560]">
            Telt niet mee in inkomsten en uitgaven
          </label>
          <p className="m-0 mt-0.5 text-small text-ink-3">
            Voor geld dat geen inkomen of uitgave is, zoals een ontvangen lening of een terugbetaling. Het saldo blijft
            kloppen. Staat in Actual als #nietmeetellen in de notitie.
          </p>
        </div>
        <Schakelaar
          id={idNiet}
          aan={nietMee}
          disabled={meetellen.isPending}
          onChange={(aan) => meetellen.mutate({ ids: [t.id], meetellen: !aan })}
        />
      </div>
      <Button icoon="repeat" onClick={() => setOpen(true)} className="w-full justify-center">
        Ook voor toekomstige betalingen…
      </Button>
      <RegelDialoog t={t} categorieen={categorieen} open={open} onOpenChange={setOpen} />
    </>
  );
}
