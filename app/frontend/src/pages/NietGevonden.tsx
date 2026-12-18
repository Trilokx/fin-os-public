import { Link } from '@tanstack/react-router';
import { PageHeader } from '../components/shell/PageHeader';
import { Card } from '../components/ui/Card';
import { LegeToestand } from '../components/ui/Toestanden';

export function NietGevonden() {
  return (
    <>
      <PageHeader naam="Niet gevonden" />
      <Card aria-label="Niet gevonden">
        <LegeToestand
          icoon="search"
          titel="Deze pagina bestaat niet"
          tekst={
            <>
              Het adres klopt niet meer, of er is een typefout in gemaakt. Ga terug naar het{' '}
              <Link to="/" className="font-medium underline underline-offset-2">
                dashboard
              </Link>
              .
            </>
          }
        />
      </Card>
    </>
  );
}
