import type { RekeningDetail } from '@finos/shared';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { VerloopKaart } from '../../components/charts/VerloopKaart';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Amount } from '../../components/ui/Amount';
import { LinkKnop } from '../../components/ui/Buttons';
import { Card, CardHeader } from '../../components/ui/Card';
import { Foutmelding, LegeToestand, Skelet } from '../../components/ui/Toestanden';
import { euro, korteDatum, tijdstipTekst } from '../../lib/format';
import { useRecenteTransacties, useRekening } from '../../lib/queries';
import { TransactieRegel } from '../transacties/TransactieRegel';
import { BankBadge } from './BankBadge';
import { RekeningBeheer } from './RekeningBeheer';

const GROEPSNAAM = {
  betalen: 'Betaalrekening',
  sparen: 'Spaarpot',
  beleggen: 'Beleggen',
  schulden: 'Lening of kaart',
  overig: 'Rekening',
} as const;

/** Wat de bank meldt tegenover wat wij optellen, in gewone woorden. */
function BankKaart({ d }: { d: RekeningDetail }) {
  const { bank } = d.rekening;
  const sync = d.meta.sync ? tijdstipTekst(d.meta.sync, d.meta.vandaag) : null;
  return (
    <Card aria-labelledby="kaart-bank" className="col-span-4 smal:col-span-12">
      <CardHeader id="kaart-bank" titel="Klopt het met de bank?" />
      {bank ? (
        <>
          <BankBadge bank={bank} sync={d.meta.sync} vandaag={d.meta.vandaag} />
          <dl className="m-0 mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 text-body">
            <dt className="text-ink-2">De bank meldt</dt>
            <dd className="m-0 text-right">
              <Amount centen={bank.bank} className="font-semibold" />
            </dd>
            <dt className="text-ink-2">Wij tellen op</dt>
            <dd className="m-0 text-right">
              <Amount centen={d.rekening.saldo} className="font-semibold" />
            </dd>
            {bank.verschil !== 0 ? (
              <>
                <dt className="font-semibold text-warn-ink">Verschil</dt>
                <dd className="m-0 text-right">
                  <Amount centen={bank.verschil} opties={{ plus: true }} className="font-semibold text-warn-ink" />
                </dd>
              </>
            ) : null}
          </dl>
          <p className="m-0 mt-4 text-small text-ink-3">
            {sync ? `Bij de sync van ${sync}. ` : ''}
            {bank.verschil === 0
              ? 'Elke transactie tot en met die sync is verwerkt.'
              : 'Er ontbreekt waarschijnlijk een boeking of er staat er een te veel. Vergelijk de laatste transacties met je bankapp.'}
          </p>
        </>
      ) : (
        <p className="m-0 flex items-start gap-2 text-small text-ink-3">
          <Icon naam="info" maat={16} className="mt-0.5 flex-none" />
          Deze rekening heeft geen bankkoppeling, dus er is geen saldo van de bank om mee te vergelijken. Het saldo is
          de optelling van de transacties.
        </p>
      )}
    </Card>
  );
}

function Inhoud({ d }: { d: RekeningDetail }) {
  const navigate = useNavigate();
  const recent = useRecenteTransacties({ rekening: [d.rekening.id] }, 12);
  return (
    <div className="grid grid-cols-12 gap-5">
      {d.verloop ? (
        <VerloopKaart
          id="kaart-saldo"
          titel="Saldo"
          verloop={d.verloop}
          omschrijving={`Saldo van ${d.rekening.naam}`}
          reeksNaam="Saldo"
          className="col-span-8 smal:col-span-12"
        />
      ) : (
        <Card aria-labelledby="kaart-saldo" className="col-span-8 smal:col-span-12">
          <CardHeader id="kaart-saldo" stijl="label" titel="Saldo" />
          <LegeToestand
            icoon="chart"
            titel="Nog geen transacties op deze rekening"
            tekst="Zodra er een boeking is, zie je hier hoe het saldo zich ontwikkelt."
          />
        </Card>
      )}
      <BankKaart d={d} />
      <Card aria-labelledby="kaart-recent" className="col-span-12">
        <CardHeader
          id="kaart-recent"
          titel="Laatste transacties"
          acties={
            <LinkKnop to="/transacties" search={{ rekening: [d.rekening.id] }}>
              Alle transacties
            </LinkKnop>
          }
        />
        {recent.data && recent.data.rijen.length > 0 ? (
          <ul aria-label="Laatste transacties" className="-mx-2 -mb-2 m-0 list-none p-0">
            {recent.data.rijen.map((t) => (
              <li key={t.id}>
                <TransactieRegel
                  t={t}
                  metRekening={false}
                  onOpen={() =>
                    void navigate({ to: '/transacties', search: { rekening: [d.rekening.id], open: t.id } })
                  }
                />
              </li>
            ))}
          </ul>
        ) : recent.isError ? (
          <Foutmelding
            titel="De transacties konden niet worden geladen"
            tekst={recent.error.message}
            opnieuw={() => void recent.refetch()}
          />
        ) : recent.data ? (
          <LegeToestand icoon="swap" titel="Nog geen transacties" tekst="Er staat nog niets op deze rekening." />
        ) : (
          <Skelet className="h-40 w-full" />
        )}
      </Card>
    </div>
  );
}

export function RekeningPage() {
  const navigate = useNavigate();
  const { id } = useParams({ from: '/rekeningen/$id' });
  const q = useRekening(id);
  const { data } = q;
  const nietGevonden = q.isError && 'status' in q.error && q.error.status === 404;

  return (
    <>
      <Link
        to="/rekeningen"
        className="mb-3 inline-flex items-center gap-1 text-small font-[550] text-ink-2 hover:text-ink"
      >
        <Icon naam="left" maat={14} />
        Alle rekeningen
      </Link>
      <PageHeader
        naam={data?.rekening.naam ?? 'Rekening'}
        {...(data
          ? {
              titel: (
                <>
                  {data.rekening.naam}
                  <span className="ml-3 align-middle text-small font-medium text-ink-3">
                    {GROEPSNAAM[data.rekening.groep]}
                  </span>
                </>
              ),
              sub: data.rekening.laatsteBoeking
                ? `${euro(data.rekening.saldo)} · laatste boeking ${korteDatum(data.rekening.laatsteBoeking)}`
                : `${euro(data.rekening.saldo)} · nog geen boekingen`,
            }
          : {})}
      />
      {data ? (
        <RekeningBeheer
          rekening={data.rekening}
          vandaag={data.meta.vandaag}
          onGesloten={() => {
            void navigate({ to: '/rekeningen' });
          }}
        />
      ) : null}
      {data ? (
        <Inhoud d={data} />
      ) : nietGevonden ? (
        <Card aria-label="Niet gevonden">
          <LegeToestand
            icoon="search"
            titel="Deze rekening bestaat niet"
            tekst="Het adres klopt niet meer, of de rekening is niet in de app te zien."
            actie={<LinkKnop to="/rekeningen">Naar alle rekeningen</LinkKnop>}
          />
        </Card>
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De rekening kon niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <div aria-busy="true" className="grid grid-cols-12 gap-5">
          <span role="status" className="sr-only">
            Rekening laden…
          </span>
          <Card aria-hidden="true" className="col-span-8 smal:col-span-12">
            <Skelet className="h-[300px] w-full" />
          </Card>
          <Card aria-hidden="true" className="col-span-4 smal:col-span-12">
            <Skelet className="h-[300px] w-full" />
          </Card>
        </div>
      )}
    </>
  );
}
