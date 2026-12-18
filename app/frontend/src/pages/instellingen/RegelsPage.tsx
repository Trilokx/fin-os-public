import type { Opties, RegelRij } from '@finos/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, LINKKNOP, Pill } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { CategorieKiezer } from '../../components/ui/CategorieKiezer';
import { Segmented } from '../../components/ui/Segmented';
import { toon } from '../../components/ui/Toast';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { proefRegel, verwijderRegel, wijzigRegel } from '../../lib/api';
import { useVertraagd } from '../../lib/debounce';
import { korteDatum, meervoud } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';
import { SLEUTELS, useOpties, useRegels } from '../../lib/queries';

type Filter = 'alle' | 'niet-recent' | 'anders';
const FASE = { voor: 'Eerst', na: 'Als laatste' } as const;
const VELD =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-body outline-none placeholder:text-ink-3 focus:border-ink';

/** Na een wijziging aan een regel: melden met "Ongedaan maken", en de lijst opnieuw ophalen. */
function useRegelActie<T>(doe: (invoer: T) => Promise<{ groep: string }>, melding: string, klaar: () => void) {
  const client = useQueryClient();
  const terug = useTerugdraaien();
  return useMutation({
    mutationFn: doe,
    onSuccess: (u) => {
      flushSync(klaar);
      toon(melding, { actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(u.groep) } });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: SLEUTELS.regels });
      void client.invalidateQueries({ queryKey: SLEUTELS.gezondheid });
    },
  });
}

function Aanpassen({
  regel,
  categorieen,
  sluit,
}: {
  regel: RegelRij;
  categorieen: Opties['categorieen'];
  sluit: () => void;
}) {
  const b = regel.bewerkbaar;
  const [op, setOp] = useState<'contains' | 'matches'>(b?.op ?? 'contains');
  const [waarde, setWaarde] = useState(b?.waarde ?? '');
  const [categorie, setCategorie] = useState<string | null>(regel.categorieId);
  const gezocht = useVertraagd(waarde.trim());
  const opslaan = useRegelActie(
    (invoer: { op: 'contains' | 'matches'; waarde: string; categorie: string }) => wijzigRegel(regel.id, invoer),
    'Regel aangepast. Bestaande transacties bleven zoals ze waren.',
    sluit,
  );
  const proef = useQuery({
    queryKey: ['regelproef', regel.id, op, gezocht, categorie],
    queryFn: () => proefRegel({ id: regel.id, op, waarde: gezocht, categorie: categorie ?? '' }),
    enabled: gezocht.length >= 2 && categorie !== null,
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 0,
  });
  const p = proef.data;
  const gekozenNaam = categorieen.find((c) => c.id === categorie)?.naam;
  const veranderd = op !== b?.op || waarde.trim() !== b?.waarde || categorie !== regel.categorieId;
  const kan = veranderd && waarde.trim().length >= 2 && categorie !== null && p?.geldig !== false && !opslaan.isPending;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!kan || categorie === null) return;
        opslaan.mutate({ op, waarde: waarde.trim(), categorie });
      }}
    >
      <div>
        <label htmlFor="regel-op" className="mb-1.5 block text-small font-medium text-ink-2">
          Als de {b?.veld === 'notes' ? 'notitie' : 'omschrijving van de bank'}
        </label>
        <select id="regel-op" className={VELD} value={op} onChange={(e) => setOp(e.target.value as typeof op)}>
          <option value="contains">deze tekst bevat</option>
          <option value="matches">past bij dit patroon</option>
        </select>
        <input
          aria-label={op === 'matches' ? 'Patroon' : 'Tekst'}
          className={`${VELD} mt-2 font-mono text-[13.5px]`}
          value={waarde}
          onChange={(e) => setWaarde(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
        />
        <p className="m-0 mt-1.5 text-small text-ink-3">
          {op === 'matches'
            ? 'Een patroon zoals Actual het leest: | is "of", ^ is "begint met". Hoofdletters maken niet uit.'
            : 'Hoofdletters maken niet uit.'}
        </p>
      </div>
      <div>
        <span className="mb-1.5 block text-small font-medium text-ink-2">Dan deze categorie</span>
        <CategorieKiezer categorieen={categorieen} gekozen={categorie} onKies={setCategorie}>
          <button
            type="button"
            className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-left text-body hover:border-ink-3"
          >
            <span className={gekozenNaam ? '' : 'text-ink-3'}>{gekozenNaam ?? 'Kies een categorie'}</span>
            <Icon naam="down" maat={15} className="text-ink-3" />
          </button>
        </CategorieKiezer>
      </div>
      <div aria-live="polite" className="rounded-2xl border border-line bg-surface-2 p-4">
        {proef.isError ? (
          <p role="alert" className="m-0 text-small text-out-ink">
            Het voorbeeld kon niet worden geladen: {proef.error.message}
          </p>
        ) : !p || proef.isFetching ? (
          <p className="m-0 text-small text-ink-3">Even kijken wat de regel raakt…</p>
        ) : !p.geldig ? (
          <p role="alert" className="m-0 text-small text-out-ink">
            Dit patroon is ongeldig: Actual kan het niet lezen.
          </p>
        ) : (
          <>
            <p className="m-0 text-[13.5px] font-[560]">
              {p.totaal === 0
                ? 'Raakt geen bestaande transacties.'
                : `Raakt ${meervoud(p.totaal, 'bestaande transactie', 'bestaande transacties')}`}
            </p>
            {p.totaal > 0 ? (
              <p className="m-0 mt-0.5 text-small text-ink-3">
                {[
                  p.zonderCategorie > 0 ? `${p.zonderCategorie} zonder categorie` : null,
                  p.anders > 0 ? `${p.anders} met een andere categorie` : null,
                  p.gelijk > 0 ? `${p.gelijk} al goed` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            {p.overlap.length > 0 ? (
              <p className="m-0 mt-2 flex items-start gap-1.5 text-small text-warn-ink">
                <Icon naam="alert" maat={14} className="mt-0.5 flex-none" />
                Ook geraakt door: {p.overlap.map((r) => r.beschrijving).join('; ')}.
              </p>
            ) : null}
            {p.voorbeelden.length > 0 ? (
              <ul aria-label="Voorbeelden" className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
                {p.voorbeelden.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-3 text-small">
                    <span className="w-12 flex-none text-ink-3">{korteDatum(r.datum)}</span>
                    <span className="min-w-0 flex-1 truncate">{r.naam}</span>
                    <Amount centen={r.bedrag} opties={{ plus: true }} className="flex-none" />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
      <p className="m-0 text-small text-ink-3">
        Alleen de regel verandert. Bestaande transacties houden hun categorie; nieuwe volgen de aangepaste regel.
      </p>
      {opslaan.isError ? (
        <p role="alert" className="m-0 text-small text-out-ink">
          {opslaan.error.message}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button disabled={opslaan.isPending} onClick={sluit}>
          Annuleer
        </Button>
        <Button type="submit" variant="primair" disabled={!kan}>
          {opslaan.isPending ? 'Bezig…' : 'Bewaar in Actual'}
        </Button>
      </div>
    </form>
  );
}

function Verwijderen({ regel, sluit }: { regel: RegelRij; sluit: () => void }) {
  const weg = useRegelActie(verwijderRegel, 'Regel verwijderd uit Actual.', sluit);
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-body">
        {regel.beschrijving}
        {regel.categorie ? ` → ${regel.categorie}` : ''}
      </p>
      <p className="m-0 text-small text-ink-3">
        Bestaande transacties houden hun categorie; nieuwe worden niet meer zo ingedeeld. Ongedaan maken zet dezelfde
        regel terug.
      </p>
      {weg.isError ? (
        <p role="alert" className="m-0 text-small text-out-ink">
          {weg.error.message}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button disabled={weg.isPending} onClick={sluit}>
          Annuleer
        </Button>
        <Button variant="primair" disabled={weg.isPending} onClick={() => weg.mutate(regel.id)}>
          {weg.isPending ? 'Bezig…' : 'Verwijder uit Actual'}
        </Button>
      </div>
    </div>
  );
}

function RegelRegel({
  r,
  kies,
}: {
  r: RegelRij;
  kies: (r: RegelRij, actie: 'aanpassen' | 'verwijderen', knop: HTMLButtonElement) => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 border-t border-line py-3 first:border-t-0 telefoon:grid-cols-1 telefoon:gap-y-2">
      <div className="min-w-0">
        <p className="m-0 text-[14px] font-[560] break-words">
          {r.beschrijving}
          <span className="font-normal text-ink-3"> → </span>
          {r.categorie ?? <span className="font-normal text-ink-3">geen categorie</span>}
        </p>
        <p className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-3">
          {r.fase !== 'normaal' ? <Pill>{FASE[r.fase]}</Pill> : null}
          {!r.geldig ? (
            <span className="inline-flex items-center gap-1 text-warn-ink">
              <Icon naam="alert" maat={13} />
              Ongeldig patroon: raakt nooit iets
            </span>
          ) : !r.beoordeelbaar ? (
            'Deze vorm kan de app niet nagaan'
          ) : r.geraakt === 0 ? (
            'Raakt geen bestaande transacties'
          ) : (
            <>
              <span>
                Raakt {r.geraakt}
                {r.laatste ? `, laatst ${korteDatum(r.laatste)}` : ''}
              </span>
              {r.recent === 0 ? <span className="text-warn-ink">· niets in het afgelopen jaar</span> : null}
              {r.anders > 0 ? <span>· {r.anders} met een andere categorie</span> : null}
            </>
          )}
        </p>
      </div>
      <div className="flex gap-2">
        {r.bewerkbaar ? (
          <Button
            className="h-9 px-3.5"
            aria-label={`Pas regel aan: ${r.beschrijving}`}
            onClick={(e) => kies(r, 'aanpassen', e.currentTarget)}
          >
            Aanpassen
          </Button>
        ) : null}
        {r.categorieId ? (
          <Button
            className="h-9 px-3.5"
            aria-label={`Verwijder regel: ${r.beschrijving}`}
            onClick={(e) => kies(r, 'verwijderen', e.currentTarget)}
          >
            Verwijder
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function RegelsPage() {
  const q = useRegels();
  const opties = useOpties();
  const [zoek, setZoek] = useState('');
  const [filter, setFilter] = useState<Filter>('alle');
  const [open, setOpen] = useState<{ regel: RegelRij; actie: 'aanpassen' | 'verwijderen' } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const data = q.data;
  const z = zoek.trim().toLowerCase();
  const lijst =
    data?.regels.filter(
      (r) =>
        (filter === 'alle' || (filter === 'niet-recent' ? r.beoordeelbaar && r.recent === 0 : r.anders > 0)) &&
        (!z || `${r.beschrijving} ${r.categorie ?? ''}`.toLowerCase().includes(z)),
    ) ?? [];
  const sluit = () => setOpen(null);

  return (
    <>
      <PageHeader naam="Regels" sub="Waarmee Actual nieuwe transacties vanzelf indeelt." />
      <p className="m-0 -mt-4 mb-5 text-small">
        <Link to="/instellingen" className={LINKKNOP}>
          ‹ Instellingen
        </Link>
      </p>
      {data ? (
        <Card aria-labelledby="kaart-regels">
          <CardHeader
            id="kaart-regels"
            titel={meervoud(data.samenvatting.totaal, 'regel', 'regels')}
            sub={[
              data.samenvatting.nietRecent > 0
                ? `${data.samenvatting.nietRecent} raakten het afgelopen jaar niets`
                : '',
              data.samenvatting.ongeldig > 0 ? `${data.samenvatting.ongeldig} ongeldig` : '',
              data.samenvatting.nietBeoordeelbaar > 0
                ? `${data.samenvatting.nietBeoordeelbaar} met een vorm die je in Actual beheert`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            acties={
              <Segmented<Filter>
                label="Toon"
                waarde={filter}
                onChange={setFilter}
                opties={[
                  { waarde: 'alle', label: 'Alle' },
                  { waarde: 'niet-recent', label: 'Niets geraakt' },
                  { waarde: 'anders', label: 'Andere categorie' },
                ]}
              />
            }
          />
          <input
            type="search"
            aria-label="Zoek in regels"
            placeholder="Zoek op tekst of categorie"
            className={`${VELD} mb-2`}
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
          />
          {lijst.length === 0 ? (
            <LegeToestand icoon="search" titel="Geen regels" tekst="Niets dat bij deze zoekopdracht of filter past." />
          ) : (
            <ul className="m-0 list-none p-0">
              {lijst.map((r) => (
                <RegelRegel
                  key={r.id}
                  r={r}
                  kies={(regel, actie, knop) => {
                    opener.current = knop;
                    setOpen({ regel, actie });
                  }}
                />
              ))}
            </ul>
          )}
        </Card>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De regels konden niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Card aria-busy="true">
          <span role="status" className="sr-only">
            Regels laden…
          </span>
          <Skelet className="h-96 w-full" />
        </Card>
      )}
      <Dialog.Root open={open !== null} onOpenChange={(o) => !o && sluit()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[86] bg-[var(--veil)]" />
          <Dialog.Content
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (opener.current?.isConnected) opener.current.focus();
            }}
            className="fixed top-1/2 left-1/2 z-[87] max-h-[90vh] w-[min(560px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] bg-surface p-6 shadow-pop outline-none telefoon:p-5"
          >
            <Dialog.Title className="m-0 text-[19px] font-semibold">
              {open?.actie === 'verwijderen' ? 'Regel verwijderen?' : 'Regel aanpassen'}
            </Dialog.Title>
            <Dialog.Description className="m-0 mt-1.5 mb-5 text-small text-ink-3">
              Wordt vastgelegd in Actual en is terug te draaien.
            </Dialog.Description>
            {open?.actie === 'aanpassen' ? (
              <Aanpassen regel={open.regel} categorieen={opties.data?.categorieen ?? []} sluit={sluit} />
            ) : open ? (
              <Verwijderen regel={open.regel} sluit={sluit} />
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
