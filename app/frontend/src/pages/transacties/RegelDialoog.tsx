import type { Opties, Toepassen, Transactie } from '@finos/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { Amount } from '../../components/ui/Amount';
import { Button } from '../../components/ui/Buttons';
import { CategorieKiezer } from '../../components/ui/CategorieKiezer';
import { haalRegelVoorbeeld } from '../../lib/api';
import { useVertraagd } from '../../lib/debounce';
import { korteDatum, meervoud } from '../../lib/format';
import { useMaakRegel } from '../../lib/indelen';

interface Props {
  t: Transactie;
  categorieen: Opties['categorieen'];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const VELD =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-body outline-none placeholder:text-ink-3 focus:border-ink';

function Inhoud({ t, categorieen, sluit }: { t: Transactie; categorieen: Opties['categorieen']; sluit: () => void }) {
  const [tekst, setTekst] = useState(t.sleutel ?? '');
  const [categorie, setCategorie] = useState<string | null>(t.categorieId);
  const [toepassen, setToepassen] = useState<Toepassen>('zonder-categorie');
  const gezocht = useVertraagd(tekst.trim());
  const maak = useMaakRegel();

  const voorbeeld = useQuery({
    queryKey: ['regelvoorbeeld', gezocht, categorie],
    queryFn: () => haalRegelVoorbeeld({ tekst: gezocht, categorie: categorie ?? '' }),
    enabled: gezocht.length >= 2 && categorie !== null,
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 0,
  });
  const v = voorbeeld.data;
  const actueel = v !== undefined && v.tekst === tekst.trim() && v.categorieId === categorie;
  const botst = actueel && v.bestaandeRegel !== null && v.bestaandeRegel.categorie !== categorie;
  const gekozenNaam = categorieen.find((c) => c.id === categorie)?.naam;
  const aantalIndelen =
    !actueel || !v
      ? 0
      : toepassen === 'geen'
        ? 0
        : toepassen === 'alles'
          ? v.zonderCategorie + v.anders
          : v.zonderCategorie;
  const kan = actueel && !voorbeeld.isFetching && !voorbeeld.isError && !botst && !maak.isPending;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!kan || categorie === null) return;
        maak.mutate({ tekst: tekst.trim(), categorie, toepassen }, { onSuccess: sluit });
      }}
    >
      <div>
        <label htmlFor="regel-tekst" className="mb-1.5 block text-small font-medium text-ink-2">
          Als de omschrijving van de bank dit bevat
        </label>
        <input
          id="regel-tekst"
          className={VELD}
          value={tekst}
          onChange={(e) => setTekst(e.target.value)}
          placeholder="Bijvoorbeeld: albert heijn"
          autoComplete="off"
          maxLength={80}
        />
        <p className="m-0 mt-1.5 text-small text-ink-3">Hoofdletters maken niet uit.</p>
      </div>

      <div>
        <span className="mb-1.5 block text-small font-medium text-ink-2">Dan deze categorie</span>
        <CategorieKiezer categorieen={categorieen} gekozen={categorie} bedrag={t.bedrag} onKies={setCategorie}>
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
        {voorbeeld.isError ? (
          <p role="alert" className="m-0 text-small text-out-ink">
            Het voorbeeld kon niet worden geladen: {voorbeeld.error.message}
          </p>
        ) : !actueel || voorbeeld.isFetching ? (
          <p className="m-0 text-small text-ink-3">
            {tekst.trim().length < 2
              ? 'Vul een tekst in om te zien welke transacties de regel raakt.'
              : categorie === null
                ? 'Kies een categorie om te zien wat de regel doet.'
                : 'Even kijken wat de regel raakt…'}
          </p>
        ) : (
          <>
            <p className="m-0 text-[13.5px] font-[560]">
              {v.totaal === 0
                ? 'Er zijn nog geen bestaande transacties met deze tekst.'
                : `Raakt ${meervoud(v.totaal, 'bestaande transactie', 'bestaande transacties')}`}
            </p>
            {v.totaal > 0 ? (
              <p className="m-0 mt-0.5 text-small text-ink-3">
                {[
                  v.zonderCategorie > 0 ? `${v.zonderCategorie} zonder categorie` : null,
                  v.anders > 0 ? `${v.anders} met een andere categorie` : null,
                  v.gelijk > 0 ? `${v.gelijk} al goed` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            {v.bestaandeRegel ? (
              <p className="m-0 mt-2 flex items-start gap-1.5 text-small text-warn-ink">
                <Icon naam="alert" maat={14} className="mt-0.5 flex-none" />
                {botst
                  ? `Er is al een regel voor deze tekst, met een andere categorie. Pas die aan in Actual, of kies een andere tekst.`
                  : 'Er is al een regel voor deze tekst met dezelfde categorie: er komt geen tweede.'}
              </p>
            ) : null}
            {v.overlap.length > 0 ? (
              <div className="m-0 mt-2 flex items-start gap-1.5 text-small text-warn-ink">
                <Icon naam="alert" maat={14} className="mt-0.5 flex-none" />
                <p className="m-0">
                  {v.overlap.length === 1 ? 'Er is al een regel' : `Er zijn al ${v.overlap.length} regels`} die deze
                  transacties raakt:{' '}
                  {v.overlap
                    .slice(0, 2)
                    .map((r) => `${r.beschrijving}${r.categorie ? ` (${r.categorie})` : ''}`)
                    .join('; ')}
                  {v.overlap.length > 2 ? '; …' : ''}. Bekijk ze onder Instellingen &gt; Regels.
                </p>
              </div>
            ) : null}
            {v.voorbeelden.length > 0 ? (
              <ul aria-label="Voorbeelden" className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
                {v.voorbeelden.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-3 text-small">
                    <span className="w-12 flex-none text-ink-3">{korteDatum(r.datum)}</span>
                    <span className="min-w-0 flex-1 truncate">{r.naam}</span>
                    <span className="hidden max-w-[120px] flex-none truncate text-ink-3 sm:inline">
                      {r.categorie ?? 'geen categorie'}
                    </span>
                    <Amount centen={r.bedrag} opties={{ plus: true }} className="flex-none" />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>

      {actueel && v && v.totaal > 0 ? (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 p-0 text-small font-medium text-ink-2">
            Wat gebeurt er met de bestaande transacties?
          </legend>
          <div className="flex flex-col gap-1">
            {(
              [
                ['zonder-categorie', `Alleen die nog geen categorie hebben (${v.zonderCategorie})`, true],
                [
                  'alles',
                  `Ook die al een andere categorie hebben (${v.zonderCategorie + v.anders} in totaal)`,
                  v.anders > 0,
                ],
                ['geen', 'Geen: de regel geldt alleen voor nieuwe transacties', true],
              ] as const
            ).map(([waarde, label, tonen]) =>
              tonen ? (
                <label
                  key={waarde}
                  className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-hover"
                >
                  <input
                    type="radio"
                    name="toepassen"
                    value={waarde}
                    checked={toepassen === waarde}
                    onChange={() => setToepassen(waarde)}
                    className="size-4 accent-[var(--ink)]"
                  />
                  <span className="text-body">{label}</span>
                </label>
              ) : null,
            )}
          </div>
        </fieldset>
      ) : null}

      {maak.isError ? (
        <p role="alert" className="m-0 text-small text-out-ink">
          {maak.error.message}
        </p>
      ) : null}

      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-surface py-3">
        <Dialog.Close asChild>
          <Button>Annuleer</Button>
        </Dialog.Close>
        <Button type="submit" variant="primair" disabled={!kan}>
          {aantalIndelen > 0 ? `Maak regel en deel ${aantalIndelen} in` : 'Maak regel'}
        </Button>
      </div>
    </form>
  );
}

/** Een regel maken uit een transactie, met een voorbeeld van wat hij raakt voordat je het doet. */
export function RegelDialoog({ t, categorieen, open, onOpenChange }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[86] animate-[veil-in_0.2s_ease-out] bg-[var(--veil)]" />
        <Dialog.Content
          aria-describedby="regel-uitleg"
          className="fixed top-1/2 left-1/2 z-[87] max-h-[90vh] w-[min(560px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 animate-[pop-in_0.18s_var(--ease-uit)] overflow-y-auto rounded-[22px] bg-surface p-6 shadow-pop outline-none telefoon:p-5"
        >
          <Dialog.Title className="m-0 text-[19px] font-semibold tracking-[-0.02em]">Regel maken</Dialog.Title>
          <Dialog.Description id="regel-uitleg" className="m-0 mt-1.5 mb-5 text-small text-ink-3">
            Bij elke nieuwe transactie waarvan de omschrijving van de bank deze tekst bevat, kiest Actual vanzelf de
            categorie.
          </Dialog.Description>
          <Inhoud t={t} categorieen={categorieen} sluit={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
