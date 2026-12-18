import type { Dashboard } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import { PageHeader } from '../../components/shell/PageHeader';
import { Card } from '../../components/ui/Card';
import { Foutmelding, Skelet } from '../../components/ui/Toestanden';
import { dagEnDatum, tijdstipTekst } from '../../lib/format';
import { useDashboard } from '../../lib/queries';
import { AandachtKaart } from './AandachtKaart';
import { CategorieKaart } from './CategorieKaart';
import { GeldKaart } from './GeldKaart';
import { KasstroomKaart } from './KasstroomKaart';
import { KomendKaart } from './KomendKaart';
import { MaandKaart } from './MaandKaart';
import { TeBeoordelenKaart } from './TeBeoordelenKaart';
import { VermogenKaart } from './VermogenKaart';

const BREED = 'col-span-7 smal:col-span-12';
const SMAL = 'col-span-5 smal:col-span-12';

export function groetVanDeDag(uur: number): string {
  if (uur < 6) return 'Goedenacht';
  if (uur < 12) return 'Goedemorgen';
  if (uur < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

function Inhoud({ data }: { data: Dashboard }) {
  return (
    <div className="grid grid-cols-12 gap-5">
      <GeldKaart data={data} className={BREED} />
      <VermogenKaart data={data} className={SMAL} />
      <MaandKaart data={data} className={BREED} />
      <KasstroomKaart data={data} className={SMAL} />
      <CategorieKaart data={data} className={BREED} />
      <TeBeoordelenKaart data={data} className={SMAL} />
      <KomendKaart className={SMAL} />
      <AandachtKaart data={data} className={BREED} />
    </div>
  );
}

/** Grijze blokken op de plek van de kaarten, zodat er bij het laden niets verspringt. */
function Laden() {
  const kaart = (className: string, sleutel: string) => (
    <Card key={sleutel} aria-hidden="true" className={className}>
      <Skelet className="mb-5 h-4 w-36" />
      <Skelet className="mb-6 h-[54px] w-64 max-w-full" />
      <Skelet className="h-[230px] w-full" />
    </Card>
  );
  return (
    <div className="grid grid-cols-12 gap-5" aria-busy="true">
      <span role="status" className="sr-only">
        Cijfers laden…
      </span>
      {kaart(BREED, 'a')}
      {kaart(SMAL, 'b')}
      {kaart(BREED, 'c')}
      {kaart(SMAL, 'd')}
    </div>
  );
}

export function DashboardPage() {
  const q = useDashboard();
  const { data } = q;
  const groet = groetVanDeDag(new Date().getHours());

  return (
    <>
      <PageHeader
        naam="Dashboard"
        titel={data?.meta.naam ? `${groet}, ${data.meta.naam}` : groet}
        sub={data ? `${dagEnDatum(data.meta.vandaag)} · zo staat je geld ervoor` : undefined}
      />
      {data && q.isRefetchError ? (
        <div className="mb-5 flex items-center gap-3 rounded-[14px] border border-line bg-surface-2 px-4 py-3 text-small text-ink-2">
          <Icon naam="alert" maat={18} className="text-warn-ink" />
          <span>
            <b className="font-semibold text-ink">Verversen mislukt.</b> Je ziet de gegevens van{' '}
            {tijdstipTekst(data.meta.geladen, data.meta.vandaag)}; de app probeert het steeds opnieuw.
          </span>
        </div>
      ) : null}
      {data ? (
        <Inhoud data={data} />
      ) : q.isError ? (
        <Card aria-label="Fout">
          <Foutmelding
            titel="De cijfers konden niet worden geladen"
            tekst={q.error.message}
            opnieuw={() => void q.refetch()}
          />
        </Card>
      ) : (
        <Laden />
      )}
    </>
  );
}
