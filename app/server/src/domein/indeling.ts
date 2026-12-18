/**
 * Welke rekening waar hoort. Eén plek voor deze namen; de rest van de code
 * kijkt alleen naar de indeling, nooit naar losse rekeningnamen.
 *
 * Vanaf fase 5 (Instellingen > Rekeningen) komt dit uit de app-database en
 * beheer je het in de app.
 */
export interface Indeling {
  /** Betaalrekeningen, in weergavevolgorde. */
  readonly betalen: readonly string[];
  /** Spaarpotten, in weergavevolgorde. */
  readonly potten: readonly string[];
  /** De creditcard: telt mee als geld op rekeningen (meestal negatief). */
  readonly kaart: string;
  /** Rekeningen die alleen als bron dienen (winkelnamen) en nooit getoond worden. */
  readonly verborgen: ReadonlySet<string>;
  /**
   * Categoriegroepen die geen uitgave zijn: vermogensopbouw (sparen, beleggen) en interne geldstromen.
   * Zowel de huidige als de nieuwe groepsnamen uit het categorievoorstel, zodat het voor en na de omzetting klopt.
   */
  readonly vermogensGroepen: ReadonlySet<string>;
  /**
   * Schulden die de app zelf bijwerkt: elke aflossing van een eigen rekening in deze categorie (en met
   * deze tekst, als die er is) verlaagt de schuld vanaf de laatste bekende stand. Rente en nieuwe
   * leningen ziet de bank niet; daarom is het saldo daarna een schatting, tot je de stand bijwerkt.
   */
  readonly aflossingen: readonly Aflossing[];
}

export interface Aflossing {
  /** De schuldrekening (buiten budget), op naam. */
  rekening: string;
  /** De categorie waarin de aflossing van de betaalrekening staat. */
  categorie: string;
  /** Moet ook in de banktekst staan; `null` = elke transactie in die categorie. */
  tekst: RegExp | null;
}

export const STANDAARD_INDELING: Indeling = {
  betalen: ['Hoofdrekening', 'Betaalrekening'],
  potten: [
    'Buffer',
    'Reizen',
    'Wonen & Vervanging',
    'Jaarlijkse & Sociale Kosten',
    'Zorg & Gezondheid',
    'Transport',
    'Kleding',
    'DBX',
  ],
  kaart: 'Creditcard',
  verborgen: new Set(['PayPal']),
  vermogensGroepen: new Set(['Vermogensopbouw', 'Sparen & vermogen', 'Interne geldstromen']),
  aflossingen: [
    { rekening: 'Klarna (achteraf betalen)', categorie: 'Achteraf betalen', tekst: /klarna/i },
    { rekening: 'Freo', categorie: 'Freo & leningen', tekst: /freo/i },
    { rekening: 'DUO', categorie: 'Studieschuld', tekst: null },
  ],
};
