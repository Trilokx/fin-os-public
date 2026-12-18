/**
 * Twee lijsten aan elkaar koppelen (bijvoorbeeld afschrijvingen "PayPal Europe"
 * op de bank en de betalingen op de PayPal-rekening) zonder te gokken.
 *
 * Naar het voorbeeld van Securo's overboekingskoppeling: een paar wordt alleen
 * gekoppeld als **elk van beide de enige beste kandidaat van de ander is**.
 * Kandidaten hebben hetzelfde bedrag en liggen binnen het venster; "beste" is
 * het kleinste verschil in dagen. Staan er twee even dichtbij, of wil een
 * kandidaat liever een ander, dan is het geen zekerheid maar twijfel, en dat
 * zeggen we in plaats van te kiezen. Na elke ronde gekoppelde paren valt de
 * concurrentie weg; dan wordt opnieuw gekeken, tot er niets meer bij komt.
 *
 * Puur: geen gegevens laden, niets schrijven. De uitkomst zegt per koppeling
 * en per twijfelgeval waarom.
 */
import type { IsoDatum } from '@finos/shared';

export interface Kant {
  id: string;
  datum: IsoDatum;
  /** Hele centen; alleen gelijke bedragen zijn kandidaat. */
  bedrag: number;
}

export interface Koppeling {
  /** Het id aan de andere kant. */
  met: string;
  /** Verschil in dagen (andere kant min deze kant). */
  dagen: number;
}

export interface Twijfel {
  /** De ids aan de andere kant die passen. */
  kandidaten: string[];
  reden: 'even-dichtbij' | 'andere-is-beter';
}

export interface KoppelUitkomst {
  paren: Map<string, Koppeling>;
  twijfel: Map<string, Twijfel>;
}

const dag = (d: IsoDatum) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/** De kandidaten van één element, dichtstbij eerst. */
function kandidatenVan(x: Kant, andere: readonly Kant[], venster: number): { k: Kant; afstand: number }[] {
  return andere
    .filter((y) => y.bedrag === x.bedrag && Math.abs(dag(y.datum) - dag(x.datum)) <= venster)
    .map((k) => ({ k, afstand: Math.abs(dag(k.datum) - dag(x.datum)) }))
    .sort((a, b) => a.afstand - b.afstand);
}

/** De enige beste kandidaat, of `null` als er geen is of als er twee even dichtbij staan. */
function enigeBeste(lijst: { k: Kant; afstand: number }[]): Kant | null {
  const [eerste, tweede] = lijst;
  if (!eerste) return null;
  if (tweede && tweede.afstand === eerste.afstand) return null;
  return eerste.k;
}

/**
 * @param links bijvoorbeeld de afschrijvingen op de bank
 * @param rechts bijvoorbeeld de betalingen op de PayPal-rekening
 * @param venster hoeveel dagen ze uit elkaar mogen liggen
 */
export function koppelWederzijds(links: readonly Kant[], rechts: readonly Kant[], venster: number): KoppelUitkomst {
  const paren = new Map<string, Koppeling>();
  let vrijL = [...links];
  let vrijR = [...rechts];
  for (;;) {
    const nieuw: [Kant, Kant][] = [];
    for (const l of vrijL) {
      const r = enigeBeste(kandidatenVan(l, vrijR, venster));
      if (r && enigeBeste(kandidatenVan(r, vrijL, venster))?.id === l.id) nieuw.push([l, r]);
    }
    if (nieuw.length === 0) break;
    const bezetL = new Set(nieuw.map(([l]) => l.id));
    const bezetR = new Set(nieuw.map(([, r]) => r.id));
    for (const [l, r] of nieuw) paren.set(l.id, { met: r.id, dagen: dag(r.datum) - dag(l.datum) });
    vrijL = vrijL.filter((l) => !bezetL.has(l.id));
    vrijR = vrijR.filter((r) => !bezetR.has(r.id));
  }

  const twijfel = new Map<string, Twijfel>();
  for (const l of vrijL) {
    const lijst = kandidatenVan(l, vrijR, venster);
    if (lijst.length === 0) continue;
    const [eerste, tweede] = lijst;
    twijfel.set(l.id, {
      kandidaten: lijst.map((x) => x.k.id),
      reden: eerste && tweede && tweede.afstand === eerste.afstand ? 'even-dichtbij' : 'andere-is-beter',
    });
  }
  return { paren, twijfel };
}
