/**
 * Voorkeuren in de browser (thema, privacystand). Opslag kan geblokkeerd zijn
 * (privévenster, strenge instellingen): dan werkt de app gewoon zonder
 * onthouden.
 */
export const opslag = {
  lees(sleutel: string): string | null {
    try {
      return localStorage.getItem(sleutel);
    } catch {
      return null;
    }
  },
  schrijf(sleutel: string, waarde: string): void {
    try {
      localStorage.setItem(sleutel, waarde);
    } catch {
      /* niet erg: de voorkeur geldt dan alleen tot het venster sluit */
    }
  },
};
