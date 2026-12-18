import { type Doel, type Doelen, type DoelInvoer, IsoDatumSchema } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, Pill } from '../../components/ui/Buttons';
import { Card } from '../../components/ui/Card';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { bewaarDoel, verwijderDoel } from '../../lib/api';
import { euro, langeDatum, maandNaam } from '../../lib/format';
import { SLEUTELS, useDoelen } from '../../lib/queries';
import { centenUitInvoer, invoerUitCenten } from '../../lib/transactiefilter';

function Status({ d }: { d: Doel }) {
  if (d.status === 'bereikt')
    return (
      <span className="inline-flex items-center gap-1 text-small font-[560] text-in-ink">
        <Icon naam="check" maat={14} />
        Bereikt
      </span>
    );
  if (d.status === 'op-koers') return <Pill>Op koers</Pill>;
  if (d.status === 'achter') return <Pill toon="let-op">Achter op schema</Pill>;
  return null;
}

/** Waarom we iets niet weten, of wat het tempo betekent. */
function Toelichting({ d }: { d: Doel }) {
  let tekst: string;
  if (d.rekeningId === null) tekst = 'Geen rekening gekoppeld: koppel een spaarpot om de voortgang te zien.';
  else if (d.status === 'bereikt')
    tekst = d.soort === 'aflossen' ? 'Helemaal afgelost.' : 'Het doelbedrag staat op de rekening.';
  else if (d.soort === 'sparen' && d.doelBedrag === null) tekst = 'Nog geen doelbedrag.';
  else if (d.verwachtBereikt)
    tekst = `In het tempo van de laatste maanden ${d.soort === 'aflossen' ? 'afgelost' : 'bereikt'} in ${maandNaam(d.verwachtBereikt)}.`;
  else tekst = 'Er komt de laatste maanden niets bij; wanneer het lukt is daarom niet te zeggen.';
  return <p className="m-0 mt-3 text-small text-ink-3">{tekst}</p>;
}

function DoelKaart({ d, wijzig }: { d: Doel; wijzig: (d: Doel, knop: HTMLButtonElement) => void }) {
  const titelId = `doel-${d.id}`;
  return (
    <Card aria-labelledby={titelId} className="col-span-6 flex flex-col smal:col-span-12">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titelId} className="m-0 flex flex-wrap items-center gap-2 text-[16px] font-[620]">
            {d.naam}
            <Status d={d} />
            {d.bevestigd ? null : <Pill>Voorstel</Pill>}
          </h2>
          <p className="m-0 mt-0.5 text-small text-ink-3">
            {d.soort === 'aflossen' ? 'Aflossen' : 'Sparen'}
            {d.rekening ? ` · ${d.rekening}` : ''}
            {d.deadline ? ` · uiterlijk ${langeDatum(d.deadline)}` : ' · geen deadline'}
          </p>
        </div>
        <Button className="h-9 px-3.5" aria-label={`Wijzig ${d.naam}`} onClick={(e) => wijzig(d, e.currentTarget)}>
          Wijzig
        </Button>
      </div>

      {d.voortgang !== null ? (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3 text-small">
            <span className="text-ink-2">
              {d.soort === 'aflossen' ? (
                <>
                  Nog <Amount centen={d.resterend ?? 0} opties={{ dec: false }} className="font-semibold" /> schuld
                </>
              ) : (
                <>
                  <Amount centen={d.saldo ?? 0} opties={{ dec: false }} className="font-semibold" /> van{' '}
                  {euro(d.doelBedrag ?? 0, { dec: false })}
                </>
              )}
            </span>
            <span className="num font-semibold">{d.voortgang}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={`Voortgang ${d.naam}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={d.voortgang}
            className="mt-2 h-2 overflow-hidden rounded-full bg-hover"
          >
            <div className="h-full rounded-full bg-in" style={{ width: `${d.voortgang}%` }} />
          </div>
        </div>
      ) : d.saldo !== null ? (
        <p className="m-0 mt-4 text-small text-ink-2">
          Op de rekening: <Amount centen={d.saldo} opties={{ dec: false }} className="font-semibold" />
        </p>
      ) : null}

      <dl className="m-0 mt-4 grid grid-cols-3 gap-3 telefoon:grid-cols-1 telefoon:gap-1.5">
        <div className="telefoon:flex telefoon:items-baseline telefoon:justify-between telefoon:gap-3">
          <dt className="text-micro text-ink-3">Nodig per maand</dt>
          <dd className="m-0 mt-0.5 num text-[14px] font-semibold">
            {d.nodigPerMaand !== null ? euro(d.nodigPerMaand, { dec: false }) : '—'}
          </dd>
        </div>
        <div className="telefoon:flex telefoon:items-baseline telefoon:justify-between telefoon:gap-3">
          <dt className="text-micro text-ink-3">Gemiddeld erbij (6 mnd)</dt>
          <dd className="m-0 mt-0.5 num text-[14px] font-semibold">
            {d.gemiddeldeInleg !== null ? euro(d.gemiddeldeInleg, { dec: false }) : '—'}
          </dd>
        </div>
        <div className="telefoon:flex telefoon:items-baseline telefoon:justify-between telefoon:gap-3">
          <dt className="text-micro text-ink-3">Gepland per maand</dt>
          <dd className="m-0 mt-0.5 num text-[14px] font-semibold">
            {d.inlegPerMaand !== null ? euro(d.inlegPerMaand, { dec: false }) : '—'}
          </dd>
        </div>
      </dl>
      <Toelichting d={d} />
    </Card>
  );
}

const VELD =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-body outline-none focus:border-ink';

interface RekeningKeuze {
  rekeningId: string;
  naam: string;
  soort: Doel['soort'];
}

function Formulier({
  doel,
  t,
  bezig,
  fout,
  verzend,
  verwijder,
  sluit,
}: {
  doel: Doel | null;
  t: Doelen;
  bezig: boolean;
  fout?: string;
  verzend: (invoer: DoelInvoer) => void;
  verwijder: () => void;
  sluit: () => void;
}) {
  const keuzes: RekeningKeuze[] = [
    ...(doel?.rekeningId ? [{ rekeningId: doel.rekeningId, naam: doel.rekening ?? '', soort: doel.soort }] : []),
    ...t.beschikbaar,
  ];
  const [naam, setNaam] = useState(doel?.naam ?? '');
  const [rekeningId, setRekeningId] = useState(doel ? (doel.rekeningId ?? '') : (t.beschikbaar[0]?.rekeningId ?? ''));
  const [bedrag, setBedrag] = useState(doel?.doelBedrag != null ? invoerUitCenten(doel.doelBedrag) : '');
  const [deadline, setDeadline] = useState(doel?.deadline ?? '');
  const [inleg, setInleg] = useState(doel?.inlegPerMaand != null ? invoerUitCenten(doel.inlegPerMaand) : '');
  const [prioriteit, setPrioriteit] = useState(String(doel?.prioriteit ?? t.doelen.length + 1));
  const [bevestigd, setBevestigd] = useState(doel?.bevestigd ?? true);
  const [invoerFout, setInvoerFout] = useState('');
  const [zeker, setZeker] = useState(false);
  const soort = keuzes.find((k) => k.rekeningId === rekeningId)?.soort ?? 'sparen';
  const gekozen = keuzes.find((k) => k.rekeningId === rekeningId);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (bezig) return;
        const doelBedrag = bedrag.trim() === '' ? null : centenUitInvoer(bedrag);
        const inlegPerMaand = inleg.trim() === '' ? null : centenUitInvoer(inleg);
        const prio = Number(prioriteit);
        if (!naam.trim() || naam.trim().length > 60) return setInvoerFout('Vul een naam in van maximaal 60 tekens.');
        if (doelBedrag === undefined || inlegPerMaand === undefined)
          return setInvoerFout('Vul bedragen in als 2500 of 2500,50, of laat ze leeg.');
        if (deadline && !IsoDatumSchema.safeParse(deadline).success)
          return setInvoerFout('Vul een bestaande datum in.');
        if (!Number.isInteger(prio) || prio < 1 || prio > 99)
          return setInvoerFout('Prioriteit is een getal van 1 tot 99.');
        setInvoerFout('');
        verzend({
          ...(doel ? { id: doel.id } : {}),
          naam: naam.trim(),
          rekeningId: rekeningId || null,
          soort,
          doelBedrag: soort === 'aflossen' ? null : doelBedrag,
          deadline: deadline || null,
          inlegPerMaand,
          prioriteit: prio,
          bevestigd,
        });
      }}
    >
      <label className="text-small font-medium text-ink-2">
        Naam
        <input
          autoComplete="off"
          className={`${VELD} mt-1.5`}
          value={naam}
          maxLength={60}
          onChange={(e) => setNaam(e.target.value)}
        />
      </label>
      <label className="text-small font-medium text-ink-2">
        Rekening
        <select className={`${VELD} mt-1.5`} value={rekeningId} onChange={(e) => setRekeningId(e.target.value)}>
          {keuzes.map((k) => (
            <option key={k.rekeningId} value={k.rekeningId}>
              {k.naam} ({k.soort === 'aflossen' ? 'aflossen' : 'sparen'})
            </option>
          ))}
          <option value="">Geen rekening</option>
        </select>
      </label>
      {soort === 'aflossen' ? (
        <p className="m-0 text-small text-ink-3">
          Doel: de schuld op {gekozen?.naam ?? 'deze rekening'} naar € 0. Rente rekenen we niet mee; die staat niet in
          je administratie.
        </p>
      ) : (
        <label className="text-small font-medium text-ink-2">
          Doelbedrag in euro
          <input
            className={`${VELD} mt-1.5`}
            inputMode="decimal"
            value={bedrag}
            onChange={(e) => setBedrag(e.target.value)}
          />
        </label>
      )}
      <div className="grid grid-cols-2 gap-4 telefoon:grid-cols-1">
        <label className="text-small font-medium text-ink-2">
          Deadline (optioneel)
          <input
            className={`${VELD} mt-1.5`}
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
        </label>
        <label className="text-small font-medium text-ink-2">
          Gepland per maand (optioneel)
          <input
            className={`${VELD} mt-1.5`}
            inputMode="decimal"
            value={inleg}
            onChange={(e) => setInleg(e.target.value)}
          />
        </label>
      </div>
      <label className="text-small font-medium text-ink-2">
        Prioriteit (1 is het belangrijkst)
        <input
          className={`${VELD} mt-1.5`}
          inputMode="numeric"
          value={prioriteit}
          onChange={(e) => setPrioriteit(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-3 text-body">
        <input type="checkbox" checked={bevestigd} onChange={(e) => setBevestigd(e.target.checked)} />
        Bevestigd (anders blijft het een voorstel)
      </label>
      {invoerFout || fout ? (
        <p role="alert" className="m-0 text-small text-out-ink">
          {invoerFout || fout}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {doel ? (
          zeker ? (
            <span className="flex items-center gap-2 text-small">
              Zeker weten?
              <Button disabled={bezig} onClick={verwijder}>
                Ja, verwijder
              </Button>
            </span>
          ) : (
            <Button disabled={bezig} onClick={() => setZeker(true)}>
              Verwijder doel
            </Button>
          )
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button disabled={bezig} onClick={sluit}>
            Annuleer
          </Button>
          <Button type="submit" variant="primair" disabled={bezig}>
            {bezig ? 'Bezig…' : doel ? 'Bewaar' : 'Voeg toe'}
          </Button>
        </span>
      </div>
    </form>
  );
}

/** `null` is een nieuw doel; `undefined` is dicht. */
type Open = Doel | null | undefined;

export function DoelenPage() {
  const q = useDoelen();
  const client = useQueryClient();
  const [open, setOpen] = useState<Open>(undefined);
  const opener = useRef<HTMLButtonElement | null>(null);
  const klaar = (t: Doelen, melding: string) => {
    client.setQueryData(SLEUTELS.doelen, t);
    flushSync(() => setOpen(undefined));
    toon(melding);
  };
  const bewaar = useMutation({
    mutationFn: bewaarDoel,
    onSuccess: (t, invoer) => klaar(t, invoer.id ? 'Doel bewaard.' : 'Doel toegevoegd.'),
  });
  const weg = useMutation({ mutationFn: verwijderDoel, onSuccess: (t) => klaar(t, 'Doel verwijderd.') });
  const bezig = bewaar.isPending || weg.isPending;
  const fout = bewaar.error?.message ?? weg.error?.message;
  const t = q.data;
  const begin = (doel: Doel | null, knop: HTMLButtonElement) => {
    opener.current = knop;
    bewaar.reset();
    weg.reset();
    setOpen(doel);
  };

  return (
    <>
      <PageHeader naam="Doelen" sub="Waar spaar je naartoe, wat los je af, en lukt dat in dit tempo?" />
      {t ? (
        <Dialog.Root
          open={open !== undefined}
          onOpenChange={(o) => {
            if (!o && !bezig) setOpen(undefined);
          }}
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 max-w-[640px] text-small text-ink-3">
              Voortgang komt uit het saldo van de gekoppelde rekening, het tempo uit wat er de laatste zes volle maanden
              netto bij kwam. Doelen staan in de app, niet in Actual.
              {t.bron === 'config'
                ? ' Ze komen nu nog uit je oude doelenlijst; zodra je er een wijzigt, bewaart de app ze zelf.'
                : ''}
            </p>
            <Button variant="primair" icoon="plus" onClick={(e) => begin(null, e.currentTarget)}>
              Doel toevoegen
            </Button>
          </div>
          {t.doelen.length === 0 ? (
            <Card aria-label="Geen doelen">
              <LegeToestand
                icoon="goal"
                titel="Nog geen doelen"
                tekst="Voeg een spaardoel of aflosdoel toe en koppel het aan een rekening."
              />
            </Card>
          ) : (
            <div className="grid grid-cols-12 gap-5">
              {t.doelen.map((d) => (
                <DoelKaart key={d.id} d={d} wijzig={begin} />
              ))}
            </div>
          )}
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[86] bg-[var(--veil)]" />
            <Dialog.Content
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                opener.current?.focus();
              }}
              onEscapeKeyDown={(e) => {
                if (bezig) e.preventDefault();
              }}
              onPointerDownOutside={(e) => {
                if (bezig) e.preventDefault();
              }}
              className="fixed top-1/2 left-1/2 z-[87] max-h-[90vh] w-[min(560px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] bg-surface p-6 shadow-pop outline-none"
            >
              <Dialog.Title className="m-0 text-[19px] font-semibold">
                {open ? `${open.naam} wijzigen` : 'Doel toevoegen'}
              </Dialog.Title>
              <Dialog.Description className="m-0 mt-1.5 mb-5 text-small text-ink-3">
                Bewaard in de app; je administratie in Actual verandert niet.
              </Dialog.Description>
              {open !== undefined ? (
                <Formulier
                  key={open?.id ?? 'nieuw'}
                  doel={open}
                  t={t}
                  bezig={bezig}
                  {...(fout ? { fout } : {})}
                  sluit={() => setOpen(undefined)}
                  verzend={(invoer) => bewaar.mutate(invoer)}
                  verwijder={() => open && weg.mutate(open.id)}
                />
              ) : null}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="Doelen konden niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-5" aria-busy="true">
          <span role="status" className="sr-only">
            Doelen laden…
          </span>
          {[1, 2].map((i) => (
            <Card key={i} aria-hidden="true" className="col-span-6 smal:col-span-12">
              <Skelet className="h-40 w-full" />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
