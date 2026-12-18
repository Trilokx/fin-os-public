/**
 * De keuzes op het scherm Kasstroom staan in het adres: per maand, kwartaal of
 * jaar, hoeveel perioden, en welke periode is uitgelicht. Zo is een weergave
 * terug te vinden en werkt de terugknop.
 */
import { type KasstroomPer, KasstroomPerSchema, type KasstroomVraag } from '@finos/shared';
import { z } from 'zod';

export const BEREIKEN: Record<KasstroomPer, readonly number[]> = {
  maand: [6, 12, 24],
  kwartaal: [4, 8, 12],
  jaar: [3, 5, 10],
};
const STANDAARD: Record<KasstroomPer, number> = { maand: 12, kwartaal: 8, jaar: 5 };
const MAANDEN_PER: Record<KasstroomPer, number> = { maand: 1, kwartaal: 3, jaar: 12 };

export const KasstroomZoekSchema = z.object({
  per: KasstroomPerSchema.optional().catch(undefined),
  aantal: z.number().int().optional().catch(undefined),
  /** De sleutel van de uitgelichte periode ("2026-09", "2026-K3", "2026"). */
  periode: z.string().min(4).max(7).optional().catch(undefined),
});
export type KasstroomZoek = z.infer<typeof KasstroomZoekSchema>;

/** Een aantal dat bij de gekozen indeling hoort, anders het standaardaantal. */
export function aantalVoor(per: KasstroomPer, aantal: number | undefined): number {
  return aantal !== undefined && BEREIKEN[per].includes(aantal) ? aantal : STANDAARD[per];
}

/** Deze maand in Nederland, als `JJJJ-MM`. */
export const dezeMaand = (nu = new Date()): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(nu).slice(0, 7);

function plusMaanden(maand: string, n: number): string {
  const [j, m] = maand.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(j, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * De vraag aan de server voor een bereik van `aantal` perioden tot en met deze
 * maand. De server lijnt uit op hele perioden en kort in tot waar gegevens zijn.
 */
export function vraagVoor(per: KasstroomPer, aantal: number, nu = new Date()): KasstroomVraag {
  const tot = dezeMaand(nu);
  return { per, van: plusMaanden(tot, -(aantal - 1) * MAANDEN_PER[per]), tot };
}
