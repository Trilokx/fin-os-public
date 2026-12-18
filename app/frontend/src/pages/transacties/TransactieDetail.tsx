import type { Transactie } from '@finos/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons/Icon';
import { Amount } from '../../components/ui/Amount';
import { Avatar } from '../../components/ui/Avatar';
import { dagEnDatum, euro, hoofdletter } from '../../lib/format';
import { CategoriePil, soortUitleg } from './TransactieRegel';

function Veld({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 border-t border-line py-3.5 text-body first:border-t-0">
      <dt className="text-small text-ink-3">{label}</dt>
      <dd className="m-0 min-w-0 break-words">{children}</dd>
    </div>
  );
}

interface Props {
  t: Transactie;
  /** Vervangt de categoriepil, bijvoorbeeld door de kiezer waarmee je hem kunt wijzigen. */
  categorie?: ReactNode;
  /** Acties onderaan het paneel. */
  acties?: ReactNode;
}

/** Alles wat de app van één transactie weet, in gewone woorden. */
export function TransactieDetail({ t, categorie, acties }: Props) {
  return (
    <div className="flex flex-1 flex-col px-6 pt-3 pb-6 telefoon:px-5">
      <div className="flex items-center gap-4">
        <Avatar
          naam={t.naam}
          overboeking={t.overboeking !== null}
          logo={t.logo}
          categorie={t.categorie}
          groep={t.groep}
          maat="lg"
        />
        <div className="min-w-0">
          <h2 className="m-0 text-[20px] leading-tight font-semibold tracking-[-0.02em] break-words">{t.naam}</h2>
          <p className="m-0 mt-0.5 text-small text-ink-3">
            {hoofdletter(dagEnDatum(t.datum))} {t.datum.slice(0, 4)}
          </p>
        </div>
      </div>
      <p className="m-0 mt-5 mb-1">
        <Amount
          centen={t.bedrag}
          opties={{ plus: true }}
          toon={t.soort === 'intern' ? 'gedempt' : 'auto'}
          className="text-[34px] leading-none font-semibold tracking-[-0.03em]"
        />
      </p>
      <p className="m-0 mb-4 text-small text-ink-3">{soortUitleg(t)}</p>

      <dl className="m-0">
        <Veld label="Categorie">
          <div className="flex flex-wrap items-center gap-2">
            {categorie ?? <CategoriePil t={t} />}
            {t.groep ? <span className="text-small text-ink-3">{t.groep}</span> : null}
          </div>
        </Veld>
        <Veld label="Rekening">
          <Link
            to="/rekeningen/$id"
            params={{ id: t.rekeningId }}
            className="inline-flex items-center gap-1 font-medium underline decoration-line-strong underline-offset-4 hover:decoration-ink"
          >
            {t.rekening}
          </Link>
        </Veld>
        {t.overboeking ? (
          <Veld label="Overboeking">
            {t.overboeking.rekening
              ? `${t.bedrag < 0 ? 'Naar' : 'Van'} ${t.overboeking.rekening}`
              : 'Geld tussen eigen rekeningen'}
            {t.overboeking.gekoppeld ? null : (
              <p className="m-0 mt-1.5 flex items-start gap-1.5 text-small text-warn-ink">
                <Icon naam="alert" maat={14} className="mt-0.5 flex-none" />
                De andere helft van deze overboeking ontbreekt. Het saldo van de andere rekening klopt daardoor niet.
              </p>
            )}
          </Veld>
        ) : null}
        {t.splitsing ? (
          <Veld label="Splitsing">
            Onderdeel van {euro(Math.abs(t.splitsing.totaal))} verdeeld over {t.splitsing.delen} categorieën
          </Veld>
        ) : null}
        {t.omschrijving ? <Veld label="Omschrijving">{t.omschrijving}</Veld> : null}
        {t.notitie ? <Veld label="Notitie">{t.notitie}</Veld> : null}
        {t.herkomst ? (
          <Veld label="Naam en koppeling">
            <span className="text-ink-2">{t.herkomst}</span>
          </Veld>
        ) : null}
        {t.bank ? (
          <Veld label="Tegenpartij bij de bank">
            <span className="break-all text-ink-2">{t.bank}</span>
          </Veld>
        ) : null}
      </dl>
      {t.banktekst ? (
        <details className="group mt-2 border-t border-line pt-3.5">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-small font-[550] text-ink-2 hover:text-ink">
            <Icon naam="right" maat={14} className="transition-transform group-open:rotate-90" />
            Alle gegevens van de bank
          </summary>
          <p className="m-0 mt-3 rounded-xl bg-surface-2 p-3.5 text-small leading-relaxed break-words text-ink-2">
            {t.banktekst}
          </p>
        </details>
      ) : null}
      {acties ? <div className="mt-auto pt-6">{acties}</div> : null}
    </div>
  );
}
