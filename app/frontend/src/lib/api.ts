/**
 * Praten met de server. Elk antwoord wordt gecontroleerd tegen het gedeelde
 * contract (@finos/shared): klopt het niet, dan zie je een foutmelding en
 * nooit een half of verkeerd getal.
 */
import {
  type Budget,
  type BudgetConceptInvoer,
  BudgetSchema,
  type BudgetToepassenUitkomst,
  BudgetToepassenUitkomstSchema,
  type BudgetVoorstel,
  BudgetVoorstelSchema,
  type BudgetVraag,
  type CategorieGebruik,
  CategorieGebruikSchema,
  type CategorieMakenInvoer,
  type CategorieMakenUitkomst,
  CategorieMakenUitkomstSchema,
  type CategorieOmzetting,
  CategorieOmzettingSchema,
  type CategorieSamenvoegenUitkomst,
  CategorieSamenvoegenUitkomstSchema,
  type CategoriseerInvoer,
  type CategoriseerUitkomst,
  CategoriseerUitkomstSchema,
  type Dashboard,
  DashboardSchema,
  type Doelen,
  DoelenSchema,
  type DoelInvoer,
  type EenmaligInvoer,
  FoutSchema,
  type Gezond,
  type Gezondheid,
  GezondheidSchema,
  GezondSchema,
  type Indeling,
  type IndelingInvoer,
  IndelingSchema,
  type Inzicht,
  type InzichtPeriode,
  InzichtSchema,
  type KaartImportInvoer,
  type KaartImportUitkomst,
  KaartImportUitkomstSchema,
  type KaartInvoer,
  type KaartVoorbeeld,
  KaartVoorbeeldSchema,
  type Kalender,
  KalenderSchema,
  type Kasstroom,
  KasstroomSchema,
  type KasstroomVraag,
  type MeetellenInvoer,
  type Nakijken,
  NakijkenSchema,
  type NakijkPeriode,
  type Opties,
  OptiesSchema,
  type Rapport,
  RapportSchema,
  type RapportVraag,
  type RapportWeergave,
  type RapportWeergaveInvoer,
  type RapportWeergaven,
  RapportWeergavenSchema,
  RapportWeergaveSchema,
  type RegelMakenInvoer,
  type RegelMakenUitkomst,
  RegelMakenUitkomstSchema,
  type RegelProef,
  type RegelProefInvoer,
  RegelProefSchema,
  type Regels,
  RegelsSchema,
  type RegelVoorbeeld,
  type RegelVoorbeeldInvoer,
  RegelVoorbeeldSchema,
  type RegelWijzigenInvoer,
  type RegelWijzigingUitkomst,
  RegelWijzigingUitkomstSchema,
  type RekeningDetail,
  RekeningDetailSchema,
  type Rekeningen,
  RekeningenSchema,
  type RekeningMakenInvoer,
  type RekeningNaamInvoer,
  type RekeningStandInvoer,
  RekeningWijzigenUitkomstSchema,
  type SchemaMakenUitkomst,
  SchemaMakenUitkomstSchema,
  type TerugdraaiUitkomst,
  TerugdraaiUitkomstSchema,
  type Terugkerend,
  TerugkerendSchema,
  type TerugkerendStatusInvoer,
  type Transactie,
  type TransactieLijst,
  TransactieLijstSchema,
  TransactieSchema,
  type TransactieVraag,
  type Vooruitblik,
  VooruitblikSchema,
  type Wijzigingen,
  WijzigingenSchema,
} from '@finos/shared';
import type { ZodType } from 'zod';

export class ApiFout extends Error {
  constructor(
    readonly status: number,
    bericht: string,
  ) {
    super(bericht);
    this.name = 'ApiFout';
  }
}

/** De server staat op dezelfde oorsprong; nginx (of de dev-server) stuurt /api/ door. */
const BASIS = '/api';

async function verzoek<T>(pad: string, schema: ZodType<T>, init: RequestInit = {}): Promise<T> {
  let antwoord: Response;
  try {
    antwoord = await fetch(`${BASIS}${pad}`, { ...init, headers: { Accept: 'application/json', ...init.headers } });
  } catch {
    throw new ApiFout(0, 'De server is niet bereikbaar.');
  }

  let json: unknown;
  try {
    json = await antwoord.json();
  } catch {
    throw new ApiFout(antwoord.status, 'De server gaf een antwoord dat de app niet begrijpt.');
  }

  if (!antwoord.ok) {
    const fout = FoutSchema.safeParse(json);
    throw new ApiFout(antwoord.status, fout.success ? fout.data.fout : `Fout ${antwoord.status}`);
  }
  const gecontroleerd = schema.safeParse(json);
  if (!gecontroleerd.success) {
    throw new ApiFout(502, 'Het antwoord van de server klopt niet met wat de app verwacht.');
  }
  return gecontroleerd.data;
}

export const haalDashboard = (): Promise<Dashboard> => verzoek('/dashboard', DashboardSchema);

/** Wat er aan een categorie hangt (transacties, regels, begrote maanden). */
export const haalCategorieGebruik = (id: string): Promise<CategorieGebruik> =>
  verzoek(`/categorieen/${encodeURIComponent(id)}/gebruik`, CategorieGebruikSchema);

/** Categorie `id` samenvoegen met `naar`: transacties en regels gaan mee, `id` wordt verborgen. */
export const voegCategorieSamen = (id: string, naar: string): Promise<CategorieSamenvoegenUitkomst> =>
  schrijf(`/categorieen/${encodeURIComponent(id)}/samenvoegen`, CategorieSamenvoegenUitkomstSchema, { naar });

/** Een uitgavencategorie toevoegen; terug te draaien via het wijzigingslog zolang ze leeg is. */
export const maakCategorie = (invoer: CategorieMakenInvoer): Promise<CategorieMakenUitkomst> =>
  schrijf('/categorieen', CategorieMakenUitkomstSchema, invoer);

export const haalKalender = (maand?: string): Promise<Kalender> =>
  verzoek(maand ? `/kalender?maand=${maand}` : '/kalender', KalenderSchema);

export const haalInzicht = (periode: InzichtPeriode): Promise<Inzicht> =>
  verzoek(`/inzicht?periode=${periode}`, InzichtSchema);

export const haalNakijken = (periode: NakijkPeriode): Promise<Nakijken> =>
  verzoek(`/nakijken?periode=${periode}`, NakijkenSchema);

/** Nu opnieuw synchroniseren en lezen uit Actual. */
export const haalGezondheid = (): Promise<Gezondheid> => verzoek('/gezondheid', GezondheidSchema);

export const vernieuwGegevens = (): Promise<Gezond> =>
  verzoek('/vernieuw', GezondSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });

export const haalRekeningen = (): Promise<Rekeningen> => verzoek('/rekeningen', RekeningenSchema);

export const haalRekening = (id: string): Promise<RekeningDetail> =>
  verzoek(`/rekeningen/${encodeURIComponent(id)}`, RekeningDetailSchema);

export const haalOpties = (): Promise<Opties> => verzoek('/opties', OptiesSchema);

export const haalTransactie = (id: string): Promise<Transactie> =>
  verzoek(`/transacties/${encodeURIComponent(id)}`, TransactieSchema);

/** Een filter als adres: lijsten als herhaalde velden, lege waarden weggelaten. */
export function transactieQuery(vraag: TransactieVraag | KasstroomVraag | RapportVraag | BudgetVraag): string {
  const q = new URLSearchParams();
  for (const [sleutel, waarde] of Object.entries(vraag) as Array<[string, unknown]>) {
    if (waarde === undefined || waarde === '') continue;
    for (const w of Array.isArray(waarde) ? waarde : [waarde]) q.append(sleutel, String(w));
  }
  const tekst = q.toString();
  return tekst ? `?${tekst}` : '';
}

export const haalTransacties = (vraag: TransactieVraag): Promise<TransactieLijst> =>
  verzoek(`/transacties${transactieQuery(vraag)}`, TransactieLijstSchema);

/** De vraag zonder de weergave: die is alleen voor het scherm, en zo deelt elke weergave dezelfde cijfers. */
const rapportAdres = (vraag: RapportVraag): string => {
  const { weergave: _weergave, ...rest } = vraag;
  return transactieQuery(rest);
};

export const haalRapport = (vraag: RapportVraag): Promise<Rapport> =>
  verzoek(`/rapport${rapportAdres(vraag)}`, RapportSchema);

/** Het adres om het rapport als CSV te downloaden (een gewone link; de browser slaat het bestand op). */
export const rapportCsvAdres = (vraag: RapportVraag): string => `${BASIS}/rapport.csv${rapportAdres(vraag)}`;

export const haalWeergaven = (): Promise<RapportWeergaven> => verzoek('/rapporten/weergaven', RapportWeergavenSchema);

export const bewaarWeergave = (invoer: RapportWeergaveInvoer): Promise<RapportWeergave> =>
  schrijf('/rapporten/weergaven', RapportWeergaveSchema, invoer);

export const verwijderWeergave = (id: string): Promise<RapportWeergaven> =>
  schrijf(`/rapporten/weergaven/${encodeURIComponent(id)}/verwijderen`, RapportWeergavenSchema, {});

export const haalBudget = (vraag: BudgetVraag): Promise<Budget> =>
  verzoek(`/budget${transactieQuery(vraag)}`, BudgetSchema);

export const haalBudgetVoorstel = (): Promise<BudgetVoorstel> => verzoek('/budget/voorstel', BudgetVoorstelSchema);

/** Eén categorie in het concept aanpassen (in de app-map; Actual verandert niet). */
export const zetBudgetConcept = (invoer: BudgetConceptInvoer): Promise<BudgetVoorstel> =>
  schrijf('/budget/concept', BudgetVoorstelSchema, invoer);

/** Het plan in Actual zetten (tracking-budget en de maandbedragen); terug te draaien via het wijzigingslog. */
export const zetBudgetInActual = (): Promise<BudgetToepassenUitkomst> =>
  schrijf('/budget/toepassen', BudgetToepassenUitkomstSchema, {});

export const wisBudgetConcept = (): Promise<BudgetVoorstel> =>
  schrijf('/budget/concept/wissen', BudgetVoorstelSchema, {});

export const haalTerugkerend = (): Promise<Terugkerend> => verzoek('/terugkerend', TerugkerendSchema);

/** Een reeks bevestigen of negeren (in de app-map; Actual verandert niet). */
export const zetTerugkerendStatus = (invoer: TerugkerendStatusInvoer): Promise<Terugkerend> =>
  schrijf('/terugkerend/status', TerugkerendSchema, invoer);

/** Een bevestigde reeks als terugkerende post in Actual zetten; terug te draaien via het wijzigingslog. */
export const zetSchemaInActual = (sleutel: string): Promise<SchemaMakenUitkomst> =>
  schrijf('/terugkerend/schema', SchemaMakenUitkomstSchema, { sleutel });

export const haalDoelen = (): Promise<Doelen> => verzoek('/doelen', DoelenSchema);

/** Een doel toevoegen (zonder id) of wijzigen (in de app-map; Actual verandert niet). */
export const bewaarDoel = (invoer: DoelInvoer): Promise<Doelen> => schrijf('/doelen', DoelenSchema, invoer);

export const verwijderDoel = (id: string): Promise<Doelen> =>
  schrijf(`/doelen/${encodeURIComponent(id)}/verwijderen`, DoelenSchema, {});

export const haalVooruitblik = (): Promise<Vooruitblik> => verzoek('/vooruitblik', VooruitblikSchema);

export const haalKasstroom = (vraag: KasstroomVraag): Promise<Kasstroom> =>
  verzoek(`/kasstroom${transactieQuery(vraag)}`, KasstroomSchema);

/** Een wijziging naar de server sturen; de browser voegt zelf de herkomst toe, en de server eist JSON. */
const schrijf = <T>(pad: string, schema: ZodType<T>, body: unknown): Promise<T> =>
  verzoek(pad, schema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Een categorie op transacties zetten, of met `null` weghalen. */
export const categoriseer = (invoer: CategoriseerInvoer): Promise<CategoriseerUitkomst> =>
  schrijf('/categoriseer', CategoriseerUitkomstSchema, invoer);

/** Transacties als eenmalig markeren of dat weghalen (het label `#eenmalig` in hun notitie in Actual). */
/** Transacties buiten inkomen en uitgaven houden (`#nietmeetellen`), of weer laten meetellen. */
export const zetMeetellen = (invoer: MeetellenInvoer): Promise<CategoriseerUitkomst> =>
  schrijf('/meetellen', CategoriseerUitkomstSchema, invoer);

export const zetEenmalig = (invoer: EenmaligInvoer): Promise<CategoriseerUitkomst> =>
  schrijf('/eenmalig', CategoriseerUitkomstSchema, invoer);

/** Wat een regel zou raken, zonder iets te wijzigen. */
export const haalRegelVoorbeeld = (invoer: RegelVoorbeeldInvoer): Promise<RegelVoorbeeld> =>
  schrijf('/regels/voorbeeld', RegelVoorbeeldSchema, invoer);

export const maakRegel = (invoer: RegelMakenInvoer): Promise<RegelMakenUitkomst> =>
  schrijf('/regels', RegelMakenUitkomstSchema, invoer);

/** Wat een creditcard-export zou doen; wijzigt niets. */
export const kaartVoorbeeld = (invoer: KaartInvoer): Promise<KaartVoorbeeld> =>
  schrijf('/creditcard/voorbeeld', KaartVoorbeeldSchema, invoer);

/** De export importeren zoals in het voorbeeld met deze sleutel; terug te draaien via het wijzigingslog. */
export const importeerKaart = (invoer: KaartImportInvoer): Promise<KaartImportUitkomst> =>
  schrijf('/creditcard/importeren', KaartImportUitkomstSchema, invoer);

export const haalCategorieVoorstel = (): Promise<CategorieOmzetting> =>
  verzoek('/categorieen/voorstel', CategorieOmzettingSchema);

export const haalIndeling = (): Promise<Indeling> => verzoek('/indeling', IndelingSchema);

/** De rekeningindeling bewaren (in de app-map; Actual verandert niet). */
export const bewaarIndeling = (invoer: IndelingInvoer): Promise<Indeling> =>
  schrijf('/indeling', IndelingSchema, invoer);

export const haalRegels = (): Promise<Regels> => verzoek('/regels', RegelsSchema);

/** Wat een (aangepaste) regel zou raken; wijzigt niets. */
export const proefRegel = (invoer: RegelProefInvoer): Promise<RegelProef> =>
  schrijf('/regels/proef', RegelProefSchema, invoer);

export const wijzigRegel = (id: string, invoer: RegelWijzigenInvoer): Promise<RegelWijzigingUitkomst> =>
  schrijf(`/regels/${encodeURIComponent(id)}/wijzigen`, RegelWijzigingUitkomstSchema, invoer);

export const verwijderRegel = (id: string): Promise<RegelWijzigingUitkomst> =>
  schrijf(`/regels/${encodeURIComponent(id)}/verwijderen`, RegelWijzigingUitkomstSchema, {});

/** Een wijziging terugdraaien met het nummer dat je bij het maken kreeg. */
export const draaiTerug = (groep: string): Promise<TerugdraaiUitkomst> =>
  schrijf(`/wijzigingen/${encodeURIComponent(groep)}/terugdraaien`, TerugdraaiUitkomstSchema, {});

export const haalWijzigingen = (): Promise<Wijzigingen> => verzoek('/wijzigingen', WijzigingenSchema);

export const maakRekening = (invoer: RekeningMakenInvoer) =>
  schrijf('/rekeningen', RekeningWijzigenUitkomstSchema, invoer);

export const wijzigRekeningNaam = (id: string, invoer: RekeningNaamInvoer) =>
  verzoek(`/rekeningen/${encodeURIComponent(id)}/naam`, RekeningWijzigenUitkomstSchema, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invoer),
  });

export const werkRekeningStandBij = (id: string, invoer: RekeningStandInvoer) =>
  schrijf(`/rekeningen/${encodeURIComponent(id)}/stand`, RekeningWijzigenUitkomstSchema, invoer);

export const sluitRekening = (id: string) =>
  schrijf(`/rekeningen/${encodeURIComponent(id)}/sluiten`, RekeningWijzigenUitkomstSchema, {});
