import { IsoDatumSchema, type Rekening } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '../../components/ui/Buttons';
import { toon } from '../../components/ui/Toast';
import { maakRekening, sluitRekening, werkRekeningStandBij, wijzigRekeningNaam } from '../../lib/api';
import { useTerugdraaien } from '../../lib/indelen';
import { centenUitInvoer, invoerUitCenten } from '../../lib/transactiefilter';

type Actie = 'maken' | 'naam' | 'stand' | 'sluiten';
const TITEL = {
  maken: 'Rekening toevoegen',
  naam: 'Naam wijzigen',
  stand: 'Stand bijwerken',
  sluiten: 'Rekening sluiten',
};
const VELD =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-body outline-none focus:border-ink';

function Formulier({
  actie,
  rekening,
  vandaag,
  bezig,
  fout,
  verzend,
  sluit,
}: {
  actie: Actie;
  rekening?: Rekening;
  vandaag: string;
  bezig: boolean;
  fout?: string;
  verzend: (invoer: { naam: string; saldo: number; datum: string; buitenBudget: boolean }) => void;
  sluit: () => void;
}) {
  const [naam, setNaam] = useState(actie === 'naam' ? (rekening?.naam ?? '') : '');
  const [bedrag, setBedrag] = useState(
    actie === 'stand' && rekening
      ? `${rekening.saldo < 0 ? '-' : ''}${invoerUitCenten(Math.abs(rekening.saldo))}`
      : '0',
  );
  const [datum, setDatum] = useState(vandaag);
  const [buitenBudget, setBuitenBudget] = useState(false);
  const [invoerFout, setInvoerFout] = useState('');
  const metNaam = actie === 'maken' || actie === 'naam';
  const metSaldo = actie === 'maken' || actie === 'stand';
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (bezig) return;
        const tekst = bedrag.trim();
        const centen = centenUitInvoer(tekst.replace(/^-/, ''));
        if (metNaam && (!naam.trim() || naam.trim().length > 80)) {
          setInvoerFout('Vul een naam in van maximaal 80 tekens.');
          return;
        }
        if (metSaldo && (centen === undefined || !IsoDatumSchema.safeParse(datum).success || datum > vandaag)) {
          setInvoerFout('Vul een geldig bedrag en een bestaande datum uiterlijk vandaag in.');
          return;
        }
        setInvoerFout('');
        verzend({
          naam: naam.trim(),
          saldo: tekst.startsWith('-') ? -(centen ?? 0) : (centen ?? 0),
          datum,
          buitenBudget,
        });
      }}
    >
      {metNaam ? (
        <label className="text-small font-medium text-ink-2">
          Naam
          <input
            autoComplete="off"
            className={`${VELD} mt-1.5`}
            value={naam}
            maxLength={80}
            onChange={(e) => setNaam(e.target.value)}
          />
        </label>
      ) : null}
      {actie === 'maken' ? (
        <label className="flex items-center gap-3 text-body">
          <input type="checkbox" checked={buitenBudget} onChange={(e) => setBuitenBudget(e.target.checked)} />
          Buiten budget
        </label>
      ) : null}
      {metSaldo ? (
        <>
          <label className="text-small font-medium text-ink-2">
            {actie === 'maken' ? 'Beginsaldo in euro' : 'Nieuwe stand in euro'}
            <input
              className={`${VELD} mt-1.5`}
              inputMode="decimal"
              value={bedrag}
              onChange={(e) => setBedrag(e.target.value)}
            />
          </label>
          <label className="text-small font-medium text-ink-2">
            Datum
            <input
              className={`${VELD} mt-1.5`}
              type="date"
              value={datum}
              max={vandaag}
              onChange={(e) => setDatum(e.target.value)}
            />
          </label>
          <p className="m-0 text-small text-ink-3">Gebruik een minteken voor een schuld, bijvoorbeeld -125,50.</p>
        </>
      ) : null}
      {actie === 'sluiten' ? (
        <p className="m-0 text-body">
          Sluit je rekening “{rekening?.naam}”? De rekening verdwijnt uit het overzicht. Bestaande transacties blijven
          bewaard.
        </p>
      ) : null}
      {invoerFout || fout ? (
        <p role="alert" className="m-0 text-small text-out-ink">
          {invoerFout || fout}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button disabled={bezig} onClick={sluit}>
          Annuleer
        </Button>
        <Button type="submit" variant="primair" disabled={bezig}>
          {bezig ? 'Bezig…' : TITEL[actie]}
        </Button>
      </div>
    </form>
  );
}

export function RekeningBeheer({
  rekening,
  vandaag,
  onGesloten,
}: {
  rekening?: Rekening;
  vandaag: string;
  onGesloten?: () => void;
}) {
  const [actie, setActie] = useState<Actie | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const client = useQueryClient();
  const terug = useTerugdraaien();
  const wijzig = useMutation({
    mutationFn: (invoer: { actie: Actie; naam: string; saldo: number; datum: string; buitenBudget: boolean }) => {
      if (invoer.actie === 'maken')
        return maakRekening({
          naam: invoer.naam,
          beginsaldo: invoer.saldo,
          datum: invoer.datum,
          buitenBudget: invoer.buitenBudget,
        });
      if (!rekening) throw new Error('Rekening ontbreekt.');
      if (invoer.actie === 'naam') return wijzigRekeningNaam(rekening.id, { naam: invoer.naam });
      if (invoer.actie === 'stand')
        return werkRekeningStandBij(rekening.id, { saldo: invoer.saldo, datum: invoer.datum });
      return sluitRekening(rekening.id);
    },
    onSuccess: (uitkomst, invoer) => {
      flushSync(() => setActie(null));
      if (invoer.actie === 'sluiten') onGesloten?.();
      const groep = uitkomst.groep;
      toon(
        uitkomst.aantal === 0 ? 'Er viel niets te wijzigen.' : `${TITEL[invoer.actie]}: gelukt.`,
        groep ? { actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(groep) } } : {},
      );
      void client.invalidateQueries();
    },
  });
  const acties: Actie[] = rekening
    ? (['naam', 'stand', 'sluiten'] as const).filter((a) => rekening.beheer[a])
    : ['maken'];
  if (acties.length === 0) return null;
  return (
    <Dialog.Root
      open={actie !== null}
      onOpenChange={(open) => {
        if (!open && !wijzig.isPending) setActie(null);
      }}
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {acties.map((a) => (
          <Button
            key={a}
            onClick={(e) => {
              opener.current = e.currentTarget;
              wijzig.reset();
              setActie(a);
            }}
          >
            {TITEL[a]}
          </Button>
        ))}
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[86] bg-[var(--veil)]" />
        <Dialog.Content
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (wijzig.isPending) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (wijzig.isPending) e.preventDefault();
          }}
          className="fixed top-1/2 left-1/2 z-[87] max-h-[90vh] w-[min(560px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] bg-surface p-6 shadow-pop outline-none"
        >
          <Dialog.Title className="m-0 text-[19px] font-semibold">{actie ? TITEL[actie] : ''}</Dialog.Title>
          <Dialog.Description className="m-0 mt-1.5 mb-5 text-small text-ink-3">
            Wijzigingen worden gecontroleerd en vastgelegd in Actual.
          </Dialog.Description>
          {actie ? (
            <Formulier
              key={actie}
              actie={actie}
              {...(rekening ? { rekening } : {})}
              vandaag={vandaag}
              bezig={wijzig.isPending}
              {...(wijzig.error ? { fout: wijzig.error.message } : {})}
              sluit={() => setActie(null)}
              verzend={(invoer) => wijzig.mutate({ ...invoer, actie })}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
