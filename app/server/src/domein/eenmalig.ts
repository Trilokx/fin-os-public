/**
 * "Telt niet mee in gemiddelden": een transactie met het label `#eenmalig` in
 * haar notitie (in Actual) is eenmalig, zoals een verhuizing of een nieuwe
 * laptop. Ze telt gewoon mee in wat je werkelijk uitgaf, maar niet in de
 * gemiddelden en niet in het budgetvoorstel, zodat een uitschieter je
 * "gewone maand" niet vertekent.
 *
 * Het label staat in Actual zelf: één bron, zichtbaar in Actual, mee in elke
 * back-up. Hoofdletters doen er niet toe; `#eenmaligheid` is een ander label.
 */
export const EENMALIG = '#eenmalig';

const LABEL = /(^|\s)#eenmalig(?=\s|$)/i;
const ALLE_LABELS = /(^|\s)#eenmalig(?=\s|$)/gi;

export function heeftEenmalig(notes: string | null | undefined): boolean {
  return LABEL.test(notes ?? '');
}

/** De notitie zonder het label (elke keer dat het voorkomt); leeg wordt `null`. */
export function zonderEenmalig(notes: string | null | undefined): string | null {
  if (!notes) return notes ?? null;
  if (!heeftEenmalig(notes)) return notes;
  const rest = notes.replace(ALLE_LABELS, '').trimEnd();
  return rest.trim() ? rest : null;
}

/** De notitie met het label erachter; staat het er al, dan verandert er niets. */
export function metEenmalig(notes: string | null | undefined): string {
  if (heeftEenmalig(notes)) return notes as string;
  const basis = (notes ?? '').trimEnd();
  return basis ? `${basis} ${EENMALIG}` : EENMALIG;
}

/**
 * "Telt niet mee": een transactie met `#nietmeetellen` in haar notitie telt niet
 * als inkomen of uitgave (wel in het saldo), zoals een ontvangen lening of een
 * terugbetaling die geen inkomen is. Zelfde regels als `#eenmalig`.
 */
export const NIET_MEETELLEN = '#nietmeetellen';
const NIET_LABEL = /(^|\s)#nietmeetellen(?=\s|$)/i;
const NIET_LABELS = /(^|\s)#nietmeetellen(?=\s|$)/gi;

export function heeftNietMeetellen(notes: string | null | undefined): boolean {
  return NIET_LABEL.test(notes ?? '');
}

export function zonderNietMeetellen(notes: string | null | undefined): string | null {
  if (!notes) return notes ?? null;
  if (!heeftNietMeetellen(notes)) return notes;
  const rest = notes.replace(NIET_LABELS, '').trimEnd();
  return rest.trim() ? rest : null;
}

export function metNietMeetellen(notes: string | null | undefined): string {
  if (heeftNietMeetellen(notes)) return notes as string;
  const basis = (notes ?? '').trimEnd();
  return basis ? `${basis} ${NIET_MEETELLEN}` : NIET_MEETELLEN;
}
