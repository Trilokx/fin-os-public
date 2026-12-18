import type { Context } from '../context';
import { Boek } from '../domein/boek';
import { amsterdamseDatum } from '../domein/datum';
import { HttpFout } from '../fout';
import type { Huidig } from '../gegevens';

const boeken = new WeakMap<Huidig, { vandaag: string; versie: number; boek: Boek }>();

/**
 * Het boek van dit moment. Per geladen stand en per kalenderdag maar één keer
 * gebouwd: alle routes delen het, en de index van transacties blijft daardoor
 * bewaard tot de volgende keer verversen.
 */
export function boekNu(ctx: Context): { boek: Boek; huidig: Huidig; nu: Date } {
  const huidig = ctx.gegevens.huidig;
  if (!huidig) throw new HttpFout(503, ctx.gegevens.fout ?? 'Nog aan het laden');
  const nu = ctx.nu();
  const vandaag = amsterdamseDatum(nu);
  let gebouwd = boeken.get(huidig);
  const versie = ctx.indeling.versie;
  if (!gebouwd || gebouwd.vandaag !== vandaag || gebouwd.versie !== versie) {
    gebouwd = { vandaag, versie, boek: new Boek(huidig.snapshot, vandaag, ctx.indeling.voor(huidig.snapshot)) };
    boeken.set(huidig, gebouwd);
  }
  return { boek: gebouwd.boek, huidig, nu };
}
