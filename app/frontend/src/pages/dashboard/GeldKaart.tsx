import type { Dashboard } from '@finos/shared';
import { VerloopKaart } from '../../components/charts/VerloopKaart';
import { Card, CardHeader } from '../../components/ui/Card';
import { LegeToestand } from '../../components/ui/Toestanden';
import { cx } from '../../lib/cx';

export function GeldKaart({ data, className }: { data: Dashboard; className?: string }) {
  const geld = data.geldOpRekeningen;
  if (geld) {
    return (
      <VerloopKaart
        id="kaart-geld"
        titel="Op je rekeningen"
        verloop={geld}
        omschrijving="Geld op je rekeningen"
        reeksNaam="Op je rekeningen"
        {...(className ? { className } : {})}
      />
    );
  }
  return (
    <Card aria-labelledby="kaart-geld" className={cx('flex flex-col', className)}>
      <CardHeader id="kaart-geld" stijl="label" titel="Op je rekeningen" />
      <LegeToestand
        icoon="bank"
        titel="Nog geen rekeningen met transacties"
        tekst="Zodra er transacties op je betaalrekeningen, spaarpotten of creditcard staan, zie je hier hoeveel geld je hebt en hoe dat zich ontwikkelt."
      />
    </Card>
  );
}
