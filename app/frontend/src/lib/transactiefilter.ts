/**
 * De filters op het scherm Transacties. Ze staan in het adres, zodat een
 * gefilterde lijst terug te vinden en te delen is, en de terugknop werkt.
 */
import { IsoDatumSchema, SoortSchema, type TransactieVraag } from '@finos/shared';
import { z } from 'zod';

/** Een onbruikbare waarde in het adres wordt genegeerd in plaats van het scherm te breken. */
const optioneel = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

export const TransactieZoekSchema = z.object({
  // Een getal in het adres ("?q=250") wordt als getal gelezen; het is toch tekst.
  q: optioneel(
    z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim())
      .pipe(z.string().min(1).max(100)),
  ),
  rekening: optioneel(z.array(z.string())),
  categorie: optioneel(z.array(z.string())),
  soort: optioneel(z.array(SoortSchema)),
  van: optioneel(IsoDatumSchema),
  tot: optioneel(IsoDatumSchema),
  /** Bedrag van–tot in centen, zonder teken. */
  min: optioneel(z.number().int().min(0)),
  max: optioneel(z.number().int().min(0)),
  /** Alleen (of juist geen) transacties die als eenmalig gemarkeerd zijn. */
  eenmalig: optioneel(z.boolean()),
  /** De transactie waarvan het detailpaneel openstaat. */
  open: optioneel(z.string().min(1)),
});
export type TransactieZoek = z.infer<typeof TransactieZoekSchema>;

/** Het filter zonder het geopende paneel: wat de server nodig heeft om te zoeken. */
export type TransactieFilter = Omit<TransactieZoek, 'open'>;

export function filterVan(zoek: TransactieZoek): TransactieFilter {
  const { open: _open, ...filter } = zoek;
  return filter;
}

export function filterNaarVraag(filter: TransactieFilter): TransactieVraag {
  const vraag: TransactieVraag = {};
  if (filter.q) vraag.q = filter.q;
  if (filter.rekening?.length) vraag.rekening = filter.rekening;
  if (filter.categorie?.length) vraag.categorie = filter.categorie;
  if (filter.soort?.length) vraag.soort = filter.soort;
  if (filter.van) vraag.van = filter.van;
  if (filter.tot) vraag.tot = filter.tot;
  if (filter.min !== undefined) vraag.min = filter.min;
  if (filter.max !== undefined) vraag.max = filter.max;
  if (filter.eenmalig !== undefined) vraag.eenmalig = filter.eenmalig;
  return vraag;
}

/** Hoeveel verschillende filters staan er aan (periode en bedrag tellen elk als één). */
export function aantalFilters(filter: TransactieFilter): number {
  return [
    Boolean(filter.q),
    Boolean(filter.rekening?.length),
    Boolean(filter.categorie?.length),
    Boolean(filter.soort?.length),
    Boolean(filter.van || filter.tot),
    filter.eenmalig !== undefined,
    filter.min !== undefined || filter.max !== undefined,
  ].filter(Boolean).length;
}

/** "12,50" of "12.5" of "12" als centen; `undefined` voor leeg of iets dat geen bedrag is. */
export function centenUitInvoer(tekst: string): number | undefined {
  const schoon = tekst.trim().replace(/^€\s*/, '');
  const m = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(schoon);
  if (!m) return undefined;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Centen als invoertekst: 1250 wordt "12,50", 1200 wordt "12". */
export function invoerUitCenten(centen: number | undefined): string {
  if (centen === undefined) return '';
  const euros = Math.floor(centen / 100);
  const cent = centen % 100;
  return cent === 0 ? String(euros) : `${euros},${String(cent).padStart(2, '0')}`;
}
