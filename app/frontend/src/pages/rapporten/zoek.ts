/**
 * De keuzes op het scherm Rapporten staan in het adres (soort, periode,
 * filters, weergave), zodat een rapport terug te vinden en te delen is. Een
 * bewaarde weergave is precies zo'n keuze met een naam.
 */
import {
  IsoDatumSchema,
  RapportGroepeerSchema,
  RapportPeriodeSchema,
  RapportPerSchema,
  type RapportSoort,
  RapportSoortSchema,
  type RapportVraag,
  type RapportWeergaveSoort,
  RapportWeergaveSoortSchema,
} from '@finos/shared';
import { z } from 'zod';

const optioneel = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const lijst = optioneel(z.array(z.string().max(100)).max(100));

export const RapportZoekSchema = z.object({
  soort: optioneel(RapportSoortSchema),
  periode: optioneel(RapportPeriodeSchema),
  van: optioneel(IsoDatumSchema),
  tot: optioneel(IsoDatumSchema),
  per: optioneel(RapportPerSchema),
  groepeer: optioneel(RapportGroepeerSchema),
  rekening: lijst,
  categorie: lijst,
  winkel: lijst,
  weergave: optioneel(RapportWeergaveSoortSchema),
});
export type RapportZoek = z.infer<typeof RapportZoekSchema>;

/** Welke weergaven bij een soort passen; de eerste is de standaard. */
export const WEERGAVEN: Record<RapportSoort, readonly RapportWeergaveSoort[]> = {
  uitgaven: ['gestapeld', 'lijn', 'donut', 'tabel'],
  inkomsten: ['gestapeld', 'lijn', 'donut', 'tabel'],
  kasstroom: ['staaf', 'lijn', 'sankey', 'tabel'],
  vermogen: ['lijn', 'staaf', 'tabel'],
};

export const WEERGAVE_LABEL: Record<RapportWeergaveSoort, string> = {
  gestapeld: 'Gestapeld',
  staaf: 'Staaf',
  lijn: 'Lijn',
  donut: 'Donut',
  sankey: 'Sankey',
  tabel: 'Tabel',
};

/** De weergave die getoond wordt: de gekozen als die bij de soort past, anders de standaard. */
export function weergaveVoor(soort: RapportSoort, weergave: RapportWeergaveSoort | undefined): RapportWeergaveSoort {
  const passend = WEERGAVEN[soort];
  return weergave && passend.includes(weergave) ? weergave : (passend[0] ?? 'tabel');
}

/** Van het adres naar de vraag aan de server; lege lijsten en een onvolledige eigen periode vallen weg. */
export function vraagVan(zoek: RapportZoek): RapportVraag {
  const soort = zoek.soort ?? 'uitgaven';
  const eigen = zoek.periode === 'eigen' && zoek.van && zoek.tot;
  const vraag: RapportVraag = {
    soort,
    periode: zoek.periode === 'eigen' && !eigen ? '6m' : (zoek.periode ?? '6m'),
    groepeer: zoek.groepeer ?? 'groep',
    weergave: weergaveVoor(soort, zoek.weergave),
  };
  if (eigen) {
    vraag.van = zoek.van;
    vraag.tot = zoek.tot;
  }
  if (zoek.per) vraag.per = zoek.per;
  if (zoek.rekening?.length) vraag.rekening = zoek.rekening;
  // Vermogen kijkt naar rekeningen, niet naar categorieën of tegenpartijen.
  if (soort !== 'vermogen' && zoek.categorie?.length) vraag.categorie = zoek.categorie;
  if (soort !== 'vermogen' && zoek.winkel?.length) vraag.winkel = zoek.winkel;
  return vraag;
}

/** Een bewaarde vraag terug naar het adres. */
export function zoekVan(vraag: RapportVraag): RapportZoek {
  return RapportZoekSchema.parse(vraag);
}
