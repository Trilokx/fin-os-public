import type { Dashboard } from '@finos/shared';
import { MeldingenLijst } from '../../components/shell/Meldingen';
import { Card, CardHeader } from '../../components/ui/Card';

/** Alles wat je moet weten om de cijfers te kunnen vertrouwen, de ernstigste bovenaan. */
export function AandachtKaart({ data, className }: { data: Dashboard; className?: string }) {
  return (
    <Card aria-labelledby="kaart-aandacht" className={className}>
      <CardHeader
        id="kaart-aandacht"
        titel="Aandacht"
        sub="De stand van je gegevens: wat klopt, en waar je iets aan kunt doen"
      />
      <MeldingenLijst meldingen={data.aandacht} className="-mx-2.5 -mb-2.5" />
    </Card>
  );
}
