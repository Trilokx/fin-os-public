import type { KaartVoorbeeld } from '@finos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { Button, LINKKNOP } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { toon } from '../../components/ui/Toast';
import { importeerKaart, kaartVoorbeeld } from '../../lib/api';
import { korteDatum, langeDatum, meervoud } from '../../lib/format';
import { useTerugdraaien } from '../../lib/indelen';

/** De inhoud van een bestand als tekst (UTF-8), ook in browsers zonder `File.text()`. */
function leesTekst(f: File): Promise<string> {
  if (typeof f.text === 'function') return f.text();
  return new Promise((klaar, mis) => {
    const lezer = new FileReader();
    lezer.onload = () => klaar(String(lezer.result ?? ''));
    lezer.onerror = () => mis(lezer.error);
    lezer.readAsText(f, 'utf-8');
  });
}

/** Zoveel nieuwe regels tonen we; de rest staat als aantal eronder. */
const MAX_TONEN = 50;

function Regel({ datum, naam, bedrag }: { datum: string; naam: string; bedrag: number }) {
  return (
    <>
      <span className="text-ink-3">{korteDatum(datum)}</span>
      <span className="min-w-0 truncate">{naam}</span>
      <Amount centen={bedrag} opties={{ plus: true }} className="text-right" />
    </>
  );
}

function Voorbeeld({ v, inhoud, klaar }: { v: KaartVoorbeeld; inhoud: string; klaar: () => void }) {
  const client = useQueryClient();
  const terug = useTerugdraaien();
  const importeer = useMutation({
    mutationFn: () => importeerKaart({ inhoud, sleutel: v.sleutel }),
    onSuccess: (u) => {
      toon(
        `${meervoud(u.toegevoegd, 'boeking', 'boekingen')} geïmporteerd${u.gekoppeld > 0 ? `, ${u.gekoppeld} gekoppeld` : ''}; ${u.ingedeeld} meteen ingedeeld door een regel.`,
        { actie: { label: 'Ongedaan maken', onClick: () => terug.mutate(u.groep) } },
      );
      klaar();
    },
    onSettled: () => void client.invalidateQueries(),
  });
  const kan = v.fouten.length === 0 && v.sleutel !== '' && v.nieuw.length + v.gekoppeld.length > 0;
  return (
    <Card aria-labelledby="kaart-voorbeeld">
      <CardHeader
        id="kaart-voorbeeld"
        titel="Wat de import doet"
        sub={`${meervoud(v.regels, 'regel', 'regels')}${v.van && v.tot ? ` van ${langeDatum(v.van)} t/m ${langeDatum(v.tot)}` : ''}, naar de rekening ${v.rekening}.`}
      />
      <dl className="m-0 grid grid-cols-3 gap-3 telefoon:grid-cols-1">
        {[
          ['Nieuw', v.nieuw.length],
          ['Gekoppeld aan een bestaande boeking', v.gekoppeld.length],
          ['Staan er al', v.aanwezig],
        ].map(([label, n]) => (
          <div key={label} className="rounded-tile border border-line bg-surface-2 p-3.5">
            <dt className="text-small text-ink-3">{label}</dt>
            <dd className="num m-0 mt-1 text-[20px] font-semibold">{n}</dd>
          </div>
        ))}
      </dl>
      {v.fouten.length > 0 ? (
        <div role="alert" className="mt-4 flex items-start gap-2 text-small text-out-ink">
          <Icon naam="alert" maat={15} className="mt-0.5 flex-none" />
          <ul className="m-0 list-none p-0">
            {v.fouten.slice(0, 10).map((f) => (
              <li key={f}>{f}</li>
            ))}
            {v.fouten.length > 10 ? <li>en nog {v.fouten.length - 10}.</li> : null}
          </ul>
        </div>
      ) : null}
      {v.gekoppeld.length > 0 ? (
        <section aria-label="Gekoppeld" className="mt-5">
          <h3 className="m-0 mb-1 text-[13.5px] font-[560]">Gekoppeld</h3>
          <p className="m-0 mb-2 text-small text-ink-3">
            Zelfde bedrag, binnen 7 dagen, op een boeking zonder kenmerk (meestal een aflossing). Die boeking krijgt de
            omschrijving van de kaart; er komt niets bij.
          </p>
          <ul className="m-0 list-none p-0">
            {v.gekoppeld.map((g) => (
              <li
                key={`${g.datum}-${g.naam}-${g.bedrag}`}
                className="grid grid-cols-[56px_minmax(0,1fr)_auto] gap-x-3 border-t border-line py-2 text-small first:border-t-0"
              >
                <Regel {...g} />
                <span />
                <span className="col-span-2 text-ink-3">
                  Bestaand: {korteDatum(g.bestaand.datum)} · {g.bestaand.naam}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {v.nieuw.length > 0 ? (
        <section aria-label="Nieuw" className="mt-5">
          <h3 className="m-0 mb-2 text-[13.5px] font-[560]">Nieuw</h3>
          <ul className="m-0 list-none p-0">
            {v.nieuw.slice(0, MAX_TONEN).map((r, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: twee gelijke aankopen op één dag kunnen; de lijst verandert niet.
                key={`${r.datum}-${r.naam}-${r.bedrag}-${i}`}
                className="grid grid-cols-[56px_minmax(0,1fr)_auto] gap-x-3 border-t border-line py-2 text-small first:border-t-0"
              >
                <Regel {...r} />
              </li>
            ))}
          </ul>
          {v.nieuw.length > MAX_TONEN ? (
            <p className="m-0 mt-2 text-small text-ink-3">en nog {v.nieuw.length - MAX_TONEN}.</p>
          ) : null}
        </section>
      ) : null}
      {importeer.isError ? (
        <p role="alert" className="m-0 mt-4 text-small text-out-ink">
          {importeer.error.message}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {v.fouten.length === 0 && v.nieuw.length + v.gekoppeld.length === 0 ? (
          <span className="mr-auto text-small text-ink-3">Alles staat er al: er valt niets te importeren.</span>
        ) : null}
        <Button variant="primair" disabled={!kan || importeer.isPending} onClick={() => importeer.mutate()}>
          {importeer.isPending
            ? 'Bezig…'
            : `Importeer ${meervoud(v.nieuw.length, 'boeking', 'boekingen')}${v.gekoppeld.length > 0 ? ` en koppel ${v.gekoppeld.length}` : ''}`}
        </Button>
      </div>
    </Card>
  );
}

export function CreditcardPage() {
  const [bestand, setBestand] = useState<{ naam: string; inhoud: string } | null>(null);
  // Na een import een nieuw invoerveld, zodat dezelfde export opnieuw gekozen kan worden.
  const [veld, setVeld] = useState(0);
  const voorbeeld = useMutation({ mutationFn: (inhoud: string) => kaartVoorbeeld({ inhoud }) });
  const kies = async (lijst: FileList | null) => {
    const f = lijst?.[0];
    if (!f) return;
    const inhoud = await leesTekst(f);
    setBestand({ naam: f.name, inhoud });
    voorbeeld.mutate(inhoud);
  };
  return (
    <>
      <PageHeader naam="Creditcard-export" sub="Kaartuitgaven die de bank-sync niet levert, uit de export van ING." />
      <p className="m-0 -mt-4 mb-5 text-small">
        <Link to="/instellingen" className={LINKKNOP}>
          ‹ Instellingen
        </Link>
      </p>
      <Card aria-labelledby="kaart-bestand" className="mb-5">
        <CardHeader
          id="kaart-bestand"
          titel="Kies de export"
          sub="In Mijn ING: creditcard › Download transacties › CSV. Een periode die al (deels) is ingelezen kan gerust: wat er al staat, blijft ongemoeid."
        />
        <label className="flex flex-wrap items-center gap-3 text-body">
          <span className="sr-only">Creditcard-export (CSV)</span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="text-small file:mr-3 file:h-10 file:cursor-pointer file:rounded-control file:border file:border-line-strong file:bg-surface file:px-4 file:text-[13.5px] file:font-[580] file:text-ink"
            key={veld}
            onChange={(e) => void kies(e.target.files)}
          />
        </label>
        <p className="m-0 mt-3 text-small text-ink-3">
          Eerst zie je wat er gebeurt; pas na je klik schrijft de app in Actual. Ongedaan maken kan daarna.
        </p>
      </Card>
      {voorbeeld.isPending ? (
        <Card aria-busy="true">
          <p role="status" className="m-0 text-small text-ink-3">
            Even kijken wat de import doet…
          </p>
        </Card>
      ) : voorbeeld.isError ? (
        <Card aria-label="Fout">
          <p role="alert" className="m-0 text-small text-out-ink">
            Het voorbeeld kon niet worden gemaakt: {voorbeeld.error.message}
          </p>
        </Card>
      ) : voorbeeld.data && bestand ? (
        <Voorbeeld
          key={voorbeeld.data.sleutel || bestand.naam}
          v={voorbeeld.data}
          inhoud={bestand.inhoud}
          klaar={() => {
            setBestand(null);
            setVeld((n) => n + 1);
            voorbeeld.reset();
          }}
        />
      ) : null}
    </>
  );
}
