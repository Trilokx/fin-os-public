/**
 * Het contract tussen server en frontend. De server valideert elk antwoord
 * hiertegen voordat het de deur uitgaat; de frontend valideert het opnieuw bij
 * binnenkomst. Zo kan een verkeerd getal of een ontbrekend veld nooit stil op
 * het scherm belanden.
 *
 * Afspraken:
 * - Bedragen zijn hele centen (geheel getal). Negatief is geld dat eruit gaat
 *   of een schuld.
 * - Onbekend is `null`, nooit 0.
 * - Datums zijn `JJJJ-MM-DD` (Amsterdamse kalenderdag), maanden `JJJJ-MM`.
 */
import { z } from 'zod';

export const CentenSchema = z.number().int();
export const IsoDatumSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const MaandSchema = z.string().regex(/^\d{4}-\d{2}$/);
export const TijdstipSchema = z.iso.datetime();

export type Centen = z.infer<typeof CentenSchema>;
export type IsoDatum = z.infer<typeof IsoDatumSchema>;
export type Maand = z.infer<typeof MaandSchema>;

/* ── Gezondheid en meldingen ─────────────────────────────────────────────── */

export const GezondSchema = z.object({
  ok: z.boolean(),
  fout: z.string().nullable(),
  geladen: TijdstipSchema.nullable(),
});
export type Gezond = z.infer<typeof GezondSchema>;

export const FoutSchema = z.object({ fout: z.string() });
export type Fout = z.infer<typeof FoutSchema>;

export const MeldingNiveauSchema = z.enum(['goed', 'info', 'let-op', 'fout']);
export type MeldingNiveau = z.infer<typeof MeldingNiveauSchema>;

export const MeldingSchema = z.object({
  /** Stabiele sleutel, bijvoorbeeld voor React-lijsten en om een melding te kunnen negeren. */
  sleutel: z.string(),
  niveau: MeldingNiveauSchema,
  titel: z.string(),
  tekst: z.string(),
  /** Waar de gebruiker het kan oplossen; `null` als er niets in de app te doen is. */
  actie: z.enum(['transacties', 'nakijken', 'rekeningen', 'instellingen']).nullable(),
});
export type Melding = z.infer<typeof MeldingSchema>;

/* ── Vooruitblik ───────────────────────────────────────────────────────── */

export const VooruitblikSchema = z.object({
  vandaag: IsoDatumSchema,
  /** Een gewone maand (zonder #eenmalig) over de laatste volle maanden; `null` zonder gegevens. */
  gewoneMaand: z
    .object({ in: CentenSchema, uit: CentenSchema, over: CentenSchema, maanden: z.number().int() })
    .nullable(),
  /** De betaalrekeningen de komende 30 dagen. */
  betaal: z.object({
    nu: CentenSchema,
    laagste: CentenSchema,
    laagsteOp: IsoDatumSchema,
    over30: CentenSchema,
    /** Vaste posten (Terugkerend) in deze 30 dagen. */
    vastIn: CentenSchema,
    vastUit: CentenSchema,
    /** Gewone uitgaven van de betaalrekeningen in 30 dagen, naast de vaste lasten. */
    gewoneUitgaven: CentenSchema,
    posten: z.number().int(),
  }),
});
export type Vooruitblik = z.infer<typeof VooruitblikSchema>;

/** De kalender van één maand: per dag werkelijk (tot vandaag) of verwacht (daarna). */
export const KalenderVraagSchema = z.object({
  maand: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
});
export type KalenderVraag = z.input<typeof KalenderVraagSchema>;

export const KalenderSchema = z.object({
  maand: z.string(),
  vandaag: IsoDatumSchema,
  /** De maanden ervoor en erna als je daarheen kunt; `null` buiten de gegevens of de projectie. */
  vorige: z.string().nullable(),
  volgende: z.string().nullable(),
  dagen: z.array(
    z.object({
      datum: IsoDatumSchema,
      /** Werkelijk binnen en uit (bij een toekomstige dag 0). */
      in: CentenSchema,
      uit: CentenSchema,
      aantal: z.number().int(),
      /** Saldo van de betaalrekeningen aan het eind van de dag; verwacht na vandaag, `null` voorbij de projectie. */
      saldo: CentenSchema.nullable(),
      geschat: z.boolean(),
      /** Verwachte vaste posten (Terugkerend) op deze dag. */
      verwacht: z.array(z.object({ naam: z.string(), bedrag: CentenSchema })),
    }),
  ),
  totaal: z.object({ in: CentenSchema, uit: CentenSchema }),
  /** De laagste stand van de betaalrekeningen in deze maand. */
  laagste: z.object({ saldo: CentenSchema, datum: IsoDatumSchema, geschat: z.boolean() }).nullable(),
});
export type Kalender = z.infer<typeof KalenderSchema>;

/* ── Datagezondheid ──────────────────────────────────────────────────────── */

/** Eén controle met haar uitkomst; `onbekend` als er niets te controleren viel. */
export const ControleSchema = z.object({
  sleutel: z.string(),
  groep: z.enum(['gegevens', 'bank', 'app', 'backup']),
  titel: z.string(),
  status: z.enum(['goed', 'let-op', 'fout', 'onbekend']),
  tekst: z.string(),
});
export type Controle = z.infer<typeof ControleSchema>;

export const GezondheidSchema = z.object({
  vandaag: IsoDatumSchema,
  controles: z.array(ControleSchema),
  samenvatting: z.object({
    goed: z.number().int(),
    letOp: z.number().int(),
    fout: z.number().int(),
    onbekend: z.number().int(),
  }),
});
export type Gezondheid = z.infer<typeof GezondheidSchema>;

/* ── Transacties ─────────────────────────────────────────────────────────── */

/**
 * Wat een transactie voor de cijfers betekent:
 * in = inkomsten, uit = uitgave, intern = geld tussen eigen rekeningen of
 * vermogensopbouw (telt nergens mee), geen = nog zonder categorie.
 */
export const SoortSchema = z.enum(['in', 'uit', 'intern', 'geen']);
export type Soort = z.infer<typeof SoortSchema>;

/**
 * Logo's die de app zelf meelevert (`frontend/public/logos/<naam>.png`, eenmalig
 * opgehaald van de site van elk merk): merken die de server in de naam herkent,
 * en banken voor overboekingen en betalingen van personen. Bij het bekijken wordt
 * niets van buiten opgehaald.
 */
export const LOGOS = [
  'action',
  'adidas',
  'albertheijn',
  'aliexpress',
  'anthropic',
  'apple',
  'barclays',
  'belastingdienst',
  'bitvavo',
  'bol',
  'brandnewday',
  'bunq',
  'bybit',
  'cloudflare',
  'coinbase',
  'commerzbank',
  'decathlon',
  'deutschebank',
  'digitalocean',
  'dirk',
  'discord',
  'esso',
  'etos',
  'figma',
  'freo',
  'gamma',
  'github',
  'google',
  'hetzner',
  'hostinger',
  'ikea',
  'ing',
  'jumbo',
  'justeat',
  'kfc',
  'klarna',
  'kruidvat',
  'lidl',
  'mastercard',
  'mediamarkt',
  'n26',
  'netflix',
  'ngrok',
  'nike',
  'notion',
  'ns',
  'obsidian',
  'odido',
  'okx',
  'openai',
  'paypal',
  'playstation',
  'qpark',
  'rabobank',
  'revolut',
  'shell',
  'sorare',
  'sportcity',
  'spotify',
  'steam',
  'tesla',
  'tikkie',
  'tradingview',
  'twitch',
  'uber',
  'ubereats',
  'vercel',
  'vgz',
  'visa',
  'vodafone',
  'youtube',
  'zalando',
  'zara',
  'ziggo',
] as const;
export const LogoSchema = z.enum(LOGOS);
export type Logo = z.infer<typeof LogoSchema>;

export const TransactieSchema = z.object({
  /** Het logo bij de tegenpartij, als de app die herkent; anders kiest de frontend een icoon bij de categorie. */
  logo: LogoSchema.nullable(),
  /** Waarom de naam of koppeling is zoals hij is (bijvoorbeeld via PayPal), in gewone woorden; `null` als er niets bijzonders is. */
  herkomst: z.string().nullable(),
  /** `#nietmeetellen`: telt niet als inkomen of uitgave (dan is `soort` intern). */
  nietMeetellen: z.boolean(),
  id: z.string(),
  datum: IsoDatumSchema,
  rekeningId: z.string(),
  rekening: z.string(),
  /** Negatief is geld dat eruit gaat. */
  bedrag: CentenSchema,
  /** De naam zoals de app hem toont: schoon, of bij een overboeking naar of van welke rekening. */
  naam: z.string(),
  /** De tegenpartij zoals de bank hem doorgaf, als die afwijkt van `naam`. */
  bank: z.string().nullable(),
  /** Eén korte, leesbare regel uit de tekst van de bank ("Pinbetaling", "Incasso maandtermijn ..."). */
  omschrijving: z.string().nullable(),
  /** De complete tekst van de bank, voor het detailpaneel. */
  banktekst: z.string().nullable(),
  /** Wat je zelf als notitie zette; de tekst van de bank staat hier niet in. */
  notitie: z.string().nullable(),
  categorieId: z.string().nullable(),
  categorie: z.string().nullable(),
  groep: z.string().nullable(),
  soort: SoortSchema,
  /** Geld van of naar een eigen rekening; `gekoppeld` is onwaar als de andere helft ontbreekt. */
  overboeking: z.object({ rekening: z.string().nullable(), gekoppeld: z.boolean() }).nullable(),
  /** Deel van een splitsing: het totaal van de splitsing en het aantal delen. */
  splitsing: z.object({ totaal: CentenSchema, delen: z.number().int() }).nullable(),
  /** Kan een categorie krijgen: niet bij een overboeking, een beginsaldo of een rekening buiten budget. */
  indeelbaar: z.boolean(),
  /** Met het label `#eenmalig` in de notitie: telt mee in wat je uitgaf, niet in gemiddelden. */
  eenmalig: z.boolean(),
  /** De tekst waarmee een regel deze tegenpartij terugvindt in wat de bank doorgeeft; `null` als die er niet is. */
  sleutel: z.string().nullable(),
});
export type Transactie = z.infer<typeof TransactieSchema>;

/** Een lijst uit de query van een adres: één waarde of een herhaling. */
const lijstVan = <T extends z.ZodType>(item: T) =>
  z.union([item, z.array(item)]).transform((v): z.infer<T>[] => (Array.isArray(v) ? v : [v]));

/** Waarmee je de transacties zoekt en filtert; alles is optioneel en combineert met EN. */
export const TransactieVraagSchema = z.object({
  /** Vrije tekst: naam, bank, notitie, categorie, rekening, of een bedrag ("12,50"). */
  q: z.string().trim().min(1).max(100).optional(),
  rekening: lijstVan(z.string()).optional(),
  /** Categorie-id's; "geen" zoekt transacties die nog een categorie nodig hebben (overboekingen niet). */
  categorie: lijstVan(z.string()).optional(),
  groep: lijstVan(z.string()).optional(),
  soort: lijstVan(SoortSchema).optional(),
  van: IsoDatumSchema.optional(),
  tot: IsoDatumSchema.optional(),
  /** Bedrag van–tot, in centen, zonder teken. */
  min: z.coerce.number().int().min(0).optional(),
  max: z.coerce.number().int().min(0).optional(),
  /** Alleen transacties die (niet) als eenmalig gemarkeerd zijn. */
  eenmalig: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(200).optional(),
});
export type TransactieVraag = z.input<typeof TransactieVraagSchema>;

export const TransactieLijstSchema = z.object({
  rijen: z.array(TransactieSchema),
  /** Aantal transacties dat aan het filter voldoet, niet alleen op deze pagina. */
  aantal: z.number().int(),
  /**
   * Som van de inkomsten en van de uitgaven binnen het filter, per soort en met
   * teruggaven verrekend: precies zoals het Dashboard telt, dus een bedrag daar
   * is hier terug te vinden. Overboekingen en vermogensopbouw tellen niet mee.
   */
  in: CentenSchema,
  uit: CentenSchema,
  /** Som van wat nog geen categorie heeft (met teken): dat telt op het Dashboard nog niet mee. */
  geen: CentenSchema,
  /** Om de volgende pagina op te halen; `null` als dit de laatste is. */
  volgende: z.string().nullable(),
  /** Transacties met een datum na vandaag: ze staan niet in de lijst en tellen nog niet mee. */
  toekomstig: z.number().int(),
});
export type TransactieLijst = z.infer<typeof TransactieLijstSchema>;

/* ── Dashboard ───────────────────────────────────────────────────────────── */

export const DeelSchema = z.object({
  sleutel: z.string(),
  naam: z.string(),
  waarde: CentenSchema,
});
export type Deel = z.infer<typeof DeelSchema>;

export const SaldoPuntSchema = z.object({ d: IsoDatumSchema, v: CentenSchema });
export type SaldoPunt = z.infer<typeof SaldoPuntSchema>;

export const PeriodeSleutelSchema = z.enum(['1M', '3M', '6M', '1J']);
export type PeriodeSleutel = z.infer<typeof PeriodeSleutelSchema>;

export const PeriodeSchema = z.object({
  sleutel: PeriodeSleutelSchema,
  /** Eerste dag van de periode; nooit vóór de eerste bekende dag. */
  vanaf: IsoDatumSchema,
  begin: CentenSchema,
  eind: CentenSchema,
  verschil: CentenSchema,
});
export type Periode = z.infer<typeof PeriodeSchema>;

export const KasstroomMaandSchema = z.object({
  m: MaandSchema,
  in: CentenSchema,
  uit: CentenSchema,
  over: CentenSchema,
  /** De lopende maand is nog niet compleet. */
  lopend: z.boolean(),
});
export type KasstroomMaand = z.infer<typeof KasstroomMaandSchema>;

export const GeldOpRekeningenSchema = z.object({
  nu: CentenSchema,
  /** Eén punt per dag, oplopend, eindigend op vandaag. */
  punten: z.array(SaldoPuntSchema),
  perioden: z.array(PeriodeSchema),
});
export type GeldOpRekeningen = z.infer<typeof GeldOpRekeningenSchema>;

export const DashboardSchema = z.object({
  meta: z.object({
    vandaag: IsoDatumSchema,
    maand: MaandSchema,
    naam: z.string().nullable(),
    geladen: TijdstipSchema,
    versie: z.string(),
    /** Laatste geslaagde bank-sync. */
    sync: TijdstipSchema.nullable(),
  }),
  /** `null` zolang er geen rekeningen of transacties zijn: het saldo is dan onbekend, niet 0. */
  geldOpRekeningen: GeldOpRekeningenSchema.nullable(),
  vermogen: z.object({
    bezit: CentenSchema,
    schuld: CentenSchema,
    netto: CentenSchema,
    bezitDelen: z.array(DeelSchema),
    schuldDelen: z.array(DeelSchema),
    /** Bewust niet meegeteld in het nettovermogen. */
    buiten: z.array(z.object({ naam: z.string(), waarde: CentenSchema, notitie: z.string() })),
  }),
  dezeMaand: z.object({
    maand: MaandSchema,
    inkomen: CentenSchema,
    uitgaven: CentenSchema,
    over: CentenSchema,
    tempo: z.object({
      dagenInMaand: z.number().int(),
      /** Dag van de maand van vandaag. */
      dagNu: z.number().int(),
      /** Cumulatieve uitgaven per dag, dag 1 t/m vandaag. */
      dezeMaand: z.array(CentenSchema),
      /**
       * Gemiddelde cumulatieve uitgaven per dag over de voorgaande volle
       * maanden waarvan gegevens bekend zijn; `null` als er geen is.
       */
      gemiddelde: z.array(CentenSchema).nullable(),
      gemiddeldeMaanden: z.number().int(),
      /** Eenmalige uitgaven in die maanden: ze tellen niet mee in het gemiddelde (of de categorievergelijking). */
      eenmalig: z.number().int(),
    }),
  }),
  kasstroom: z.object({
    /** Laatste 12 maanden, niet eerder dan de eerste bekende maand. */
    maanden: z.array(KasstroomMaandSchema),
    samenvatting: z.object({
      volleMaanden: z.number().int(),
      /** Gemiddeld over per volle maand; `null` zonder volle maanden. */
      gemiddeldOver: CentenSchema.nullable(),
      /** Eenmalige transacties in de volle maanden: ze tellen niet mee in het gemiddelde. */
      eenmalig: z.number().int(),
      maandenTekort: z.number().int(),
    }),
  }),
  /**
   * Uitgaven per categorie deze maand tot vandaag, naast het gemiddelde tot
   * dezelfde dag in de voorgaande volle maanden. Alleen categorieën die
   * meetellen als uitgave.
   */
  categorieen: z.object({
    maand: MaandSchema,
    /** Aantal voorgaande volle maanden achter het gemiddelde; 0 betekent dat er niets te vergelijken valt. */
    gemiddeldeMaanden: z.number().int(),
    /** De grootste categorieën, van groot naar klein. */
    rijen: z.array(
      z.object({
        id: z.string(),
        naam: z.string(),
        groep: z.string(),
        dezeMaand: CentenSchema,
        /** `null` als er geen voorgaande volle maand is om mee te vergelijken. */
        gemiddeld: CentenSchema.nullable(),
      }),
    ),
    /** Wat er deze maand aan uitgaven buiten de getoonde categorieën valt; rijen plus overig is het totaal. */
    overig: CentenSchema,
  }),
  /** Transacties zonder categorie van de laatste drie maanden. */
  teBeoordelen: z.object({
    aantal: z.number().int(),
    recent: z.array(TransactieSchema),
  }),
  aandacht: z.array(MeldingSchema),
});
export type Dashboard = z.infer<typeof DashboardSchema>;

/* ── Rekeningen ──────────────────────────────────────────────────────────── */

export const RekeningGroepSleutelSchema = z.enum(['betalen', 'sparen', 'beleggen', 'schulden', 'overig']);
export type RekeningGroepSleutel = z.infer<typeof RekeningGroepSleutelSchema>;

/** Het verloop van een saldo, per dag; dezelfde vorm voor geld op rekeningen, nettovermogen en één rekening. */
export const VerloopSchema = GeldOpRekeningenSchema;
export type Verloop = GeldOpRekeningen;

/** Vergelijking van onze optelling met het saldo dat de bank meldde bij de laatste sync. */
export const BankStatusSchema = z.object({
  status: z.enum(['klopt', 'wijkt-af']),
  /** Het saldo volgens de bank. */
  bank: CentenSchema,
  /** Bank min onze optelling van de transacties; 0 als het klopt. */
  verschil: CentenSchema,
});
export type BankStatus = z.infer<typeof BankStatusSchema>;

export const RekeningSchema = z.object({
  id: z.string(),
  naam: z.string(),
  groep: RekeningGroepSleutelSchema,
  saldo: CentenSchema,
  buitenBudget: z.boolean(),
  /** Handelingen die veilig kunnen op deze rekening. De server controleert ze opnieuw bij schrijven. */
  beheer: z.object({ naam: z.boolean(), stand: z.boolean(), sluiten: z.boolean() }),
  /** Datum van de laatste boeking (niet het beginsaldo); `null` zonder boekingen. */
  laatsteBoeking: IsoDatumSchema.nullable(),
  aantalBoekingen: z.number().int(),
  /** `null`: er is geen banksaldo om mee te vergelijken (handmatig, creditcard-export, spaarpot). */
  bank: BankStatusSchema.nullable(),
  /** Saldo per dag over de laatste 60 dagen, eindigend vandaag; `null` bij minder dan een week geschiedenis. */
  lijn: z.array(CentenSchema).nullable(),
  /**
   * Bij een schuld die de app zelf bijwerkt: de aflossingen sinds de laatste bekende stand die al in
   * het saldo zitten. Rente en nieuwe leningen zitten er niet in: het saldo is dan een schatting.
   */
  afgeleid: z.object({ sinds: IsoDatumSchema, aantal: z.number().int(), bedrag: CentenSchema }).nullable(),
});
export type Rekening = z.infer<typeof RekeningSchema>;

export const RekeningGroepSchema = z.object({
  sleutel: RekeningGroepSleutelSchema,
  naam: z.string(),
  totaal: CentenSchema,
  rekeningen: z.array(RekeningSchema),
});
export type RekeningGroep = z.infer<typeof RekeningGroepSchema>;

export const RekeningenSchema = z.object({
  meta: z.object({
    vandaag: IsoDatumSchema,
    geladen: TijdstipSchema,
    /** Laatste geslaagde bank-sync. */
    sync: TijdstipSchema.nullable(),
  }),
  netto: CentenSchema,
  bezit: CentenSchema,
  schuld: CentenSchema,
  groepen: z.array(RekeningGroepSchema),
  verloop: z.object({
    /**
     * Nettovermogen per dag, alleen vanaf de dag dat alle rekeningen bestonden:
     * eerder is niet bekend en wordt niet verzonnen. `null` zolang dat minder dan twee dagen is.
     */
    netto: VerloopSchema.nullable(),
    /** De eerste dag waarvoor het nettovermogen compleet is; `null` zonder transacties. */
    nettoVanaf: IsoDatumSchema.nullable(),
    /** Geld op de betaalrekeningen, spaarpotten en creditcard; heeft de langste geschiedenis. */
    geld: VerloopSchema.nullable(),
  }),
  bankControle: z.object({
    /** Rekeningen met een banksaldo om mee te vergelijken. */
    gecontroleerd: z.number().int(),
    klopt: z.number().int(),
    wijktAf: z.number().int(),
  }),
  /**
   * Wat bewust (of per ongeluk) niet in het nettovermogen zit, met de reden.
   * `letOp`: er ontbreekt waarschijnlijk geld of schuld die wel mee zou moeten tellen.
   */
  nietMee: z.array(
    z.object({ naam: z.string(), bedrag: CentenSchema.nullable(), reden: z.string(), letOp: z.boolean() }),
  ),
});
export type Rekeningen = z.infer<typeof RekeningenSchema>;

export const RekeningDetailSchema = z.object({
  meta: RekeningenSchema.shape.meta,
  rekening: RekeningSchema,
  /** Saldo per dag sinds de eerste boeking; `null` zonder boekingen. */
  verloop: VerloopSchema.nullable(),
});
export type RekeningDetail = z.infer<typeof RekeningDetailSchema>;

/** De keuzes voor filters en de categoriekiezer. */
export const OptiesSchema = z.object({
  /** De kalenderdag van de server: waar "deze maand" en "vorige maand" in de filters van uitgaan. */
  vandaag: IsoDatumSchema,
  rekeningen: z.array(
    z.object({
      id: z.string(),
      naam: z.string(),
      groep: RekeningGroepSleutelSchema,
      gesloten: z.boolean(),
      buitenBudget: z.boolean(),
    }),
  ),
  categorieen: z.array(
    z.object({
      id: z.string(),
      naam: z.string(),
      groepId: z.string(),
      groep: z.string(),
      inkomen: z.boolean(),
      verborgen: z.boolean(),
      /** Wat een transactie met deze categorie voor de cijfers is: inkomen, uitgave, of vermogensopbouw (telt niet als uitgave). */
      telt: z.enum(['in', 'uit', 'intern']),
    }),
  ),
});
export type Opties = z.infer<typeof OptiesSchema>;

/* ── Kasstroom ───────────────────────────────────────────────────────────── */

export const KasstroomPerSchema = z.enum(['maand', 'kwartaal', 'jaar']);
export type KasstroomPer = z.infer<typeof KasstroomPerSchema>;

export const KasstroomVraagSchema = z.object({
  per: KasstroomPerSchema.default('maand'),
  /** Eerste en laatste maand van het bereik; zonder: een standaardbereik tot en met deze maand. */
  van: MaandSchema.optional(),
  tot: MaandSchema.optional(),
});
export type KasstroomVraag = z.input<typeof KasstroomVraagSchema>;

const BinnenUitSchema = z.object({
  in: CentenSchema,
  uit: CentenSchema,
  over: CentenSchema,
  /** Deel van het inkomen dat overbleef, in procenten met één decimaal; `null` zonder inkomen. */
  spaarquote: z.number().nullable(),
});

export const KasstroomPeriodeSchema = BinnenUitSchema.extend({
  /** `2026-09`, `2026-K3` of `2026`. */
  sleutel: z.string(),
  van: IsoDatumSchema,
  tot: IsoDatumSchema,
  /** De periode waar vandaag in valt. */
  lopend: z.boolean(),
  /** Een hele periode met gegevens: niet lopend en niet de periode waarin de gegevens beginnen. */
  volledig: z.boolean(),
});
export type KasstroomPeriode = z.infer<typeof KasstroomPeriodeSchema>;

const VerdelingCategorieSchema = z.object({ id: z.string(), naam: z.string(), bedrag: CentenSchema });
export const VerdelingGroepSchema = z.object({
  groep: z.string(),
  /** Positief: zoveel ging eruit (bij uitgaven) of kwam binnen (bij inkomsten), teruggaven verrekend. */
  bedrag: CentenSchema,
  categorieen: z.array(VerdelingCategorieSchema),
});
export type VerdelingGroep = z.infer<typeof VerdelingGroepSchema>;

export const SankeySchema = z.object({
  knopen: z.array(
    z.object({ id: z.string(), naam: z.string(), soort: z.enum(['in', 'totaal', 'uit', 'over', 'tekort']) }),
  ),
  /** Alle stromen zijn positief; wat erin gaat is gelijk aan wat eruit gaat. */
  stromen: z.array(z.object({ van: z.string(), naar: z.string(), bedrag: CentenSchema.positive() })),
});
export type Sankey = z.infer<typeof SankeySchema>;

export const KasstroomSchema = z.object({
  per: KasstroomPerSchema,
  vandaag: IsoDatumSchema,
  /** De eerste maand met gegevens; `null` als er nog niets is. */
  eersteMaand: MaandSchema.nullable(),
  /** Het werkelijke bereik (ingekort tot waar gegevens zijn); `null` als er niets te tonen is. */
  van: MaandSchema.nullable(),
  tot: MaandSchema.nullable(),
  perioden: z.array(KasstroomPeriodeSchema),
  /** Opgeteld over het hele bereik; zelfde regels als het Dashboard. */
  totaal: BinnenUitSchema,
  /** Gemiddelde per volledige periode, zonder `#eenmalig`; `null` zonder volledige periode. */
  gemiddeld: z
    .object({
      perioden: z.number().int(),
      in: CentenSchema,
      uit: CentenSchema,
      over: CentenSchema,
      /** Eenmalige transacties in die perioden: ze tellen niet mee in dit gemiddelde. */
      eenmalig: z.number().int(),
    })
    .nullable(),
  uitgaven: z.array(VerdelingGroepSchema),
  inkomsten: z.array(VerdelingGroepSchema),
  /** Transacties die nog een categorie nodig hebben: ze tellen nergens mee tot ze zijn ingedeeld. */
  zonderCategorie: z.object({ aantal: z.number().int(), bedrag: CentenSchema }),
  /** Waar het meeste geld heen ging, op schone naam; teruggaven verrekend. */
  winkels: z.array(z.object({ naam: z.string(), bedrag: CentenSchema, aantal: z.number().int() })),
  sankey: SankeySchema,
});
export type Kasstroom = z.infer<typeof KasstroomSchema>;

/* ── Rapporten ───────────────────────────────────────────────────────────── */

export const RapportSoortSchema = z.enum(['uitgaven', 'inkomsten', 'kasstroom', 'vermogen']);
export type RapportSoort = z.infer<typeof RapportSoortSchema>;
export const RapportPeriodeSchema = z.enum(['deze-maand', 'vorige-maand', '3m', '6m', '12m', 'dit-jaar', 'eigen']);
export type RapportPeriode = z.infer<typeof RapportPeriodeSchema>;
export const RapportPerSchema = z.enum(['dag', 'week', 'maand', 'kwartaal', 'jaar']);
export type RapportPer = z.infer<typeof RapportPerSchema>;
export const RapportGroepeerSchema = z.enum(['groep', 'categorie', 'winkel', 'rekening']);
export type RapportGroepeer = z.infer<typeof RapportGroepeerSchema>;
/** Hoe het rapport getoond wordt; de server rekent er niet mee, maar een bewaarde weergave onthoudt het. */
export const RapportWeergaveSoortSchema = z.enum(['gestapeld', 'staaf', 'lijn', 'donut', 'sankey', 'tabel']);
export type RapportWeergaveSoort = z.infer<typeof RapportWeergaveSoortSchema>;

/** Wat een rapport laat zien. Ook de vorm waarin een weergave wordt bewaard. */
export const RapportVraagSchema = z.object({
  soort: RapportSoortSchema.default('uitgaven'),
  periode: RapportPeriodeSchema.default('6m'),
  /** Alleen bij `periode=eigen`. */
  van: IsoDatumSchema.optional(),
  tot: IsoDatumSchema.optional(),
  /** Zonder: gekozen naar de lengte van de periode. */
  per: RapportPerSchema.optional(),
  /** Waarop uitgaven en inkomsten worden verdeeld. */
  groepeer: RapportGroepeerSchema.default('groep'),
  rekening: lijstVan(z.string()).optional(),
  categorie: lijstVan(z.string()).optional(),
  /** Schone namen van tegenpartijen, precies zoals de lijst ze toont. */
  winkel: lijstVan(z.string().max(100)).optional(),
  weergave: RapportWeergaveSoortSchema.optional(),
});
export type RapportVraag = z.input<typeof RapportVraagSchema>;

export const RapportReeksSchema = z.object({
  id: z.string(),
  naam: z.string(),
  /** Waar de kleur op volgt: binnen, uit, over, bezit, schuld, netto, of een deel van een verdeling. */
  rol: z.enum(['in', 'uit', 'over', 'bezit', 'schuld', 'netto', 'deel', 'overig']),
  /** Eén waarde per vak; `null` waar het niet bekend is (vermogen vóórdat alle rekeningen bestonden). */
  waarden: z.array(CentenSchema.nullable()),
});
export type RapportReeks = z.infer<typeof RapportReeksSchema>;

export const RapportSchema = z.object({
  soort: RapportSoortSchema,
  periode: RapportPeriodeSchema,
  van: IsoDatumSchema,
  tot: IsoDatumSchema,
  per: RapportPerSchema,
  groepeer: RapportGroepeerSchema,
  vandaag: IsoDatumSchema,
  /** De vakken van de tijdas: dag `2026-09-30`, week `2026-W39`, maand `2026-09`, kwartaal `2026-K3`, jaar `2026`. */
  vakken: z.array(z.object({ sleutel: z.string(), van: IsoDatumSchema, tot: IsoDatumSchema, lopend: z.boolean() })),
  /** Bij uitgaven en inkomsten de grootste delen plus "Overige"; bij kasstroom binnen/uit/over; bij vermogen bezit/schuld/netto. */
  reeksen: z.array(RapportReeksSchema),
  /** Alle delen met hun totaal over de periode, groot naar klein; bij kasstroom binnen en uit; bij vermogen per rekening op de einddatum. */
  rijen: z.array(z.object({ id: z.string(), naam: z.string(), bedrag: CentenSchema, aantal: z.number().int() })),
  /** Uitgaven: totaal uit; inkomsten: totaal binnen; kasstroom: over; vermogen: netto op de einddatum (of `null`). */
  totaal: CentenSchema.nullable(),
  /** Aantal transacties dat meetelt. */
  aantal: z.number().int(),
  /** Nog niet ingedeeld binnen de filters: telt niet mee. */
  zonderCategorie: z.object({ aantal: z.number().int(), bedrag: CentenSchema }),
  sankey: SankeySchema.nullable(),
  /** Een eerlijke kanttekening, bijvoorbeeld vanaf wanneer het vermogen bekend is. */
  opmerking: z.string().nullable(),
});
export type Rapport = z.infer<typeof RapportSchema>;

export const RapportWeergaveSchema = z.object({
  id: z.string(),
  naam: z.string().trim().min(1).max(60),
  vraag: RapportVraagSchema,
  gemaakt: TijdstipSchema,
});
export type RapportWeergave = z.infer<typeof RapportWeergaveSchema>;
export const RapportWeergavenSchema = z.object({ weergaven: z.array(RapportWeergaveSchema) });
export type RapportWeergaven = z.infer<typeof RapportWeergavenSchema>;
export const RapportWeergaveInvoerSchema = z.object({
  naam: z.string().trim().min(1).max(60),
  vraag: RapportVraagSchema,
});
export type RapportWeergaveInvoer = z.input<typeof RapportWeergaveInvoerSchema>;

/* ── Budget ──────────────────────────────────────────────────────────────── */

/** De lagen van het flexibele budget: vaste lasten, niet elke maand, het vrije deel, zakelijk en sparen. */
export const BudgetLaagSchema = z.enum(['vast', 'niet-maandelijks', 'flexibel', 'zakelijk', 'sparen']);
export type BudgetLaag = z.infer<typeof BudgetLaagSchema>;

export const BudgetVraagSchema = z.object({
  /** Eerste getoonde maand; zonder: deze maand. */
  van: MaandSchema.optional(),
  /** Eén tot vijf maanden naast elkaar. */
  maanden: z.coerce.number().int().min(1).max(5).default(1),
});
export type BudgetVraag = z.input<typeof BudgetVraagSchema>;

/** Eén cel: begroot (of `null`: geen plan voor die maand), werkelijk en wat er over is. */
export const BudgetCelSchema = z.object({
  begroot: CentenSchema.nullable(),
  /** Positief: zoveel ging eruit (bij sparen: zoveel ging opzij), teruggaven verrekend. */
  besteed: CentenSchema,
  /** Begroot min besteed; `null` zonder plan. Negatief is meer uitgegeven dan gepland. */
  over: CentenSchema.nullable(),
});
export type BudgetCel = z.infer<typeof BudgetCelSchema>;

export const BudgetSchema = z.object({
  vandaag: IsoDatumSchema,
  /** Zoals Actual het budget nu voert; het flexibele budget gaat uit van `tracking`. */
  soort: z.enum(['envelope', 'tracking']).nullable(),
  /** Vanaf deze maand is er een plan; eerdere maanden tonen alleen wat er gebeurde. */
  planStart: MaandSchema,
  maanden: z.array(z.object({ maand: MaandSchema, lopend: z.boolean(), plan: z.boolean() })),
  lagen: z.array(
    z.object({
      laag: BudgetLaagSchema,
      totaal: z.array(BudgetCelSchema),
      groepen: z.array(
        z.object({
          groep: z.string(),
          totaal: z.array(BudgetCelSchema),
          categorieen: z.array(
            z.object({
              id: z.string(),
              naam: z.string(),
              /** Waar de laag vandaan komt: het categorievoorstel, jouw keuze, of geschat omdat het voorstel deze categorie niet kent. */
              laagBron: z.enum(['voorstel', 'eigen', 'geschat']),
              cellen: z.array(BudgetCelSchema),
            }),
          ),
        }),
      ),
    }),
  ),
  /** Inkomsten per maand: wat er binnenkwam, en wat begroot was (bij een tracking-budget). */
  inkomen: z.array(z.object({ begroot: CentenSchema.nullable(), ontvangen: CentenSchema })),
  /** Alle uitgavenlagen samen (zonder sparen). */
  uitgaven: z.array(BudgetCelSchema),
  /** Wat het budget in Actual nu onbetrouwbaar maakt; de basis van het opschoonvoorstel. */
  gezondheid: z.object({
    negatieveBegrotingen: z.number().int(),
    /** Begrotingen in maanden ná deze maand, alleen bij een envelopbudget (bij tracking is dat het plan). */
    vooruitBegroot: z.number().int(),
    /** Maanden vóór de planstart waarin begroot precies gelijk is aan besteed: een spiegel, geen plan. */
    gespiegeldeMaanden: z.number().int(),
  }),
});
export type Budget = z.infer<typeof BudgetSchema>;

/** Het voorstel voor een schoon budget (fase 3, stap 3.5): per categorie een maandbedrag uit je gemiddelden. */
export const BudgetVoorstelSchema = z.object({
  vandaag: IsoDatumSchema,
  /** De maanden waaruit het gemiddelde komt (volle maanden; niet-maandelijks: een heel jaar). */
  basis: z.object({ van: MaandSchema, tot: MaandSchema, maanden: z.number().int(), jaarVan: MaandSchema }),
  /** De maanden die het nieuwe plan krijgen. */
  plan: z.object({ van: MaandSchema, tot: MaandSchema }),
  /** Op hoeveel centen wordt afgerond (500 = op € 5). */
  afronding: z.number().int(),
  lagen: z.array(
    z.object({
      laag: BudgetLaagSchema,
      totaal: CentenSchema,
      categorieen: z.array(
        z.object({
          id: z.string(),
          naam: z.string(),
          groep: z.string(),
          laagBron: z.enum(['voorstel', 'eigen', 'geschat']),
          /** Gemiddeld per maand over de basis, zonder `#eenmalig`. */
          gemiddeld: CentenSchema,
          /** Afgerond, nooit negatief: het voorgestelde maandbedrag. */
          voorstel: CentenSchema,
          /** Jouw eigen maandbedrag uit het concept; `null` als je het voorstel volgt. */
          eigen: CentenSchema.nullable(),
          /** Wat in het plan komt: jouw bedrag, anders het voorstel. */
          bedrag: CentenSchema,
          /** De laag volgens het voorstel (zonder jouw keuze), om naar terug te kunnen. */
          laagVoorstel: BudgetLaagSchema,
          /** De lagen die bij deze categorie passen (een uitgave kan geen sparen zijn, en omgekeerd). */
          lagenMogelijk: z.array(BudgetLaagSchema),
          /** In hoeveel maanden van de basis er iets op stond. */
          maandenActief: z.number().int(),
        }),
      ),
    }),
  ),
  /** Gemiddeld inkomen per maand over de basis, zonder `#eenmalig`. */
  inkomen: CentenSchema,
  /** Alle uitgavenlagen samen (zonder sparen). */
  uitgaven: CentenSchema,
  sparen: CentenSchema,
  /** Inkomen min uitgaven min sparen: wat er naar verwachting overblijft per maand. */
  ruimte: CentenSchema,
  /** Eenmalige transacties in de basis; ze tellen niet mee. */
  eenmalig: z.number().int(),
});
export type BudgetVoorstel = z.infer<typeof BudgetVoorstelSchema>;

/** Eén categorie in het concept aanpassen; `null` haalt jouw keuze weg. */
export const BudgetConceptInvoerSchema = z
  .object({
    categorie: z.string().min(1),
    laag: BudgetLaagSchema.nullable().optional(),
    bedrag: CentenSchema.min(0).max(100_000_000).nullable().optional(),
  })
  .refine((x) => x.laag !== undefined || x.bedrag !== undefined, 'Geef een laag of een bedrag');
export type BudgetConceptInvoer = z.input<typeof BudgetConceptInvoerSchema>;

/** Het plan in Actual zetten: tracking-budget en per categorie het maandbedrag voor de planmaanden. */
export const BudgetToepassenUitkomstSchema = z.object({
  /** Het nummer van deze wijziging, om hem terug te draaien; `null` als alles al zo stond. */
  groep: z.string().nullable(),
  /** Aantal bedragen (maand x categorie) dat veranderde. */
  aantal: z.number().int(),
  /** Of het budgettype werd omgezet naar tracking. */
  omgezet: z.boolean(),
  van: MaandSchema,
  tot: MaandSchema,
});
export type BudgetToepassenUitkomst = z.infer<typeof BudgetToepassenUitkomstSchema>;

/* ── Terugkerend ─────────────────────────────────────────────────────────── */

export const RitmeSchema = z.enum(['week', 'maand', 'kwartaal', 'jaar']);
export type Ritme = z.infer<typeof RitmeSchema>;

export const ReeksSchema = z.object({
  /** Stabiel per reeks: incasso (incassant + machtiging) of schone naam, met de richting. */
  sleutel: z.string(),
  naam: z.string(),
  /** Het logo van de tegenpartij, zoals bij de transacties; `null` als de app hem niet herkent. */
  logo: LogoSchema.nullable(),
  richting: z.enum(['uit', 'in']),
  ritme: RitmeSchema,
  /** Gewoonlijk bedrag (mediaan van de laatste drie), altijd positief. */
  bedrag: CentenSchema,
  /** Laagste en hoogste van de laatste zes keer: een vaste last als bereik. */
  bedragMin: CentenSchema,
  bedragMax: CentenSchema,
  /** Bijna steeds hetzelfde bedrag. */
  vast: z.boolean(),
  /** Gewoonlijke dag van de maand; `null` bij een wekelijks ritme. */
  dag: z.number().int().min(1).max(31).nullable(),
  laatste: IsoDatumSchema,
  /** Wanneer de volgende wordt verwacht. */
  volgende: IsoDatumSchema,
  /** `gemist`: verwacht, maar (nog) niet gezien. */
  status: z.enum(['actief', 'gemist']),
  abonnement: z.boolean(),
  /** Geld dat opzij gaat (vermogensopbouw): geen uitgave, telt apart. */
  sparen: z.boolean(),
  categorieId: z.string().nullable(),
  categorie: z.string().nullable(),
  rekening: z.string(),
  aantal: z.number().int(),
  /** Omgerekend naar een maand (week × 52 / 12, kwartaal / 3, jaar / 12). */
  perMaand: CentenSchema,
  prijsstijging: z.object({ van: CentenSchema, naar: CentenSchema, datum: IsoDatumSchema }).nullable(),
  /** Jouw oordeel; `null` als je nog niets koos. */
  gebruiker: z.enum(['bevestigd', 'genegeerd']).nullable(),
  /** Hoe de reeks herkend is. */
  herkend: z.enum(['incasso', 'naam']),
  /** De rekening en (meestal voorkomende) tegenpartij in Actual; nodig voor een terugkerende post. */
  rekeningId: z.string(),
  betalerId: z.string().nullable(),
  /** De terugkerende post (schedule) in Actual die bij deze reeks past, als die er is. */
  schema: z.object({ id: z.string(), naam: z.string(), volgende: IsoDatumSchema.nullable() }).nullable(),
});
export type Reeks = z.infer<typeof ReeksSchema>;

export const TerugkerendSchema = z.object({
  vandaag: IsoDatumSchema,
  /** Zonder de genegeerde reeksen. */
  reeksen: z.array(ReeksSchema),
  /** Verwacht in de komende 30 dagen, oudste eerst; uitgaven negatief. */
  komend: z.array(
    z.object({
      datum: IsoDatumSchema,
      sleutel: z.string(),
      naam: z.string(),
      logo: LogoSchema.nullable(),
      categorie: z.string().nullable(),
      bedrag: CentenSchema,
      gemist: z.boolean(),
    }),
  ),
  totalen: z.object({
    /** Vaste uitgaven, zonder sparen. */
    uitPerMaand: CentenSchema,
    inPerMaand: CentenSchema,
    abonnementenPerMaand: CentenSchema,
    sparenPerMaand: CentenSchema,
  }),
  genegeerd: z.array(ReeksSchema),
  /** Terugkerende posten in Actual die bij geen herkende reeks passen (handmatig gemaakt, of gestopt). */
  schemasZonderReeks: z.array(z.object({ id: z.string(), naam: z.string(), volgende: IsoDatumSchema.nullable() })),
});
export type Terugkerend = z.infer<typeof TerugkerendSchema>;

export const TerugkerendStatusInvoerSchema = z.object({
  sleutel: z.string().min(1).max(200),
  status: z.enum(['bevestigd', 'genegeerd']).nullable(),
});
export type TerugkerendStatusInvoer = z.infer<typeof TerugkerendStatusInvoerSchema>;

/** Een bevestigde reeks als terugkerende post (schedule) in Actual zetten. */
export const SchemaMakenInvoerSchema = z.object({ sleutel: z.string().min(1).max(200) });
export type SchemaMakenInvoer = z.infer<typeof SchemaMakenInvoerSchema>;

export const SchemaMakenUitkomstSchema = z.object({
  /** De wijzigingsgroep; terugdraaien haalt de post weer uit Actual. */
  groep: z.string(),
  schema: z.string(),
  naam: z.string(),
});
export type SchemaMakenUitkomst = z.infer<typeof SchemaMakenUitkomstSchema>;

/* ── Doelen ──────────────────────────────────────────────────────────────── */

/** Wat je over een doel vastlegt. */
export const DoelInvoerSchema = z.object({
  /** Leeg bij een nieuw doel. */
  id: z.string().min(1).max(60).optional(),
  naam: z.string().trim().min(1).max(60),
  /** De rekening (spaarpot of schuld) waar het doel bij hoort; `null` als er (nog) geen rekening is. */
  rekeningId: z.string().nullable(),
  /** Sparen naar een bedrag, of een schuld aflossen tot nul. */
  soort: z.enum(['sparen', 'aflossen']),
  /** Bij sparen het doelbedrag; bij aflossen niet nodig (doel is nul). */
  doelBedrag: CentenSchema.min(0).nullable(),
  deadline: IsoDatumSchema.nullable(),
  /** Wat je van plan bent per maand opzij te zetten. */
  inlegPerMaand: CentenSchema.min(0).nullable(),
  prioriteit: z.number().int().min(1).max(99),
  bevestigd: z.boolean(),
});
export type DoelInvoer = z.input<typeof DoelInvoerSchema>;

export const DoelSchema = DoelInvoerSchema.extend({
  id: z.string(),
  rekening: z.string().nullable(),
  /** Saldo van de rekening nu; `null` zonder rekening. Bij een schuld negatief. */
  saldo: CentenSchema.nullable(),
  /** Nog te gaan: tot het doelbedrag, of tot nul bij aflossen; `null` als dat niet bekend is. */
  resterend: CentenSchema.nullable(),
  /** 0–100; `null` zonder doelbedrag of rekening. */
  voortgang: z.number().int().min(0).max(100).nullable(),
  /** Nodig per maand om de deadline te halen; `null` zonder deadline of als het al bereikt is. */
  nodigPerMaand: CentenSchema.nullable(),
  /** Gemiddeld netto erbij per maand over de laatste zes volle maanden; `null` zonder rekening. */
  gemiddeldeInleg: CentenSchema.nullable(),
  /** Netto erbij per maand, de laatste twaalf maanden (bij aflossen: wat er afgelost is). */
  inleg: z.array(z.object({ maand: MaandSchema, bedrag: CentenSchema })),
  /** In welke maand het doel bij de gemiddelde inleg bereikt wordt; `null` als dat niet te zeggen is. */
  verwachtBereikt: MaandSchema.nullable(),
  status: z.enum(['bereikt', 'op-koers', 'achter', 'onbekend']),
});
export type Doel = z.infer<typeof DoelSchema>;

export const DoelenSchema = z.object({
  vandaag: IsoDatumSchema,
  doelen: z.array(DoelSchema),
  /** Spaarpotten en schulden zonder doel: daar kun je er een voor maken. */
  beschikbaar: z.array(z.object({ rekeningId: z.string(), naam: z.string(), soort: z.enum(['sparen', 'aflossen']) })),
  /** `config`: nog zoals in config/doelen.csv; `app`: aangepast in de app (app-map). */
  bron: z.enum(['config', 'app']),
});
export type Doelen = z.infer<typeof DoelenSchema>;

/* ── Wijzigen ────────────────────────────────────────────────────────────── */

const RekeningNaamSchema = z.string().trim().min(1).max(80);
const RekeningDatumSchema = IsoDatumSchema.refine((v) => {
  const datum = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(datum.getTime()) && datum.toISOString().slice(0, 10) === v && v >= '1900-01-01';
}, 'Kies een bestaande datum vanaf 1900');
const RekeningCentenSchema = CentenSchema.min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);

export const RekeningMakenInvoerSchema = z
  .object({
    naam: RekeningNaamSchema,
    buitenBudget: z.boolean(),
    beginsaldo: RekeningCentenSchema,
    datum: RekeningDatumSchema,
  })
  .strict();
export type RekeningMakenInvoer = z.infer<typeof RekeningMakenInvoerSchema>;

export const RekeningNaamInvoerSchema = z.object({ naam: RekeningNaamSchema }).strict();
export type RekeningNaamInvoer = z.infer<typeof RekeningNaamInvoerSchema>;
export const RekeningStandInvoerSchema = z.object({ saldo: RekeningCentenSchema, datum: RekeningDatumSchema }).strict();
export type RekeningStandInvoer = z.infer<typeof RekeningStandInvoerSchema>;

export const RekeningWijzigenUitkomstSchema = z.object({
  groep: z.string().nullable(),
  rekeningId: z.string(),
  aantal: z.number().int(),
});
export type RekeningWijzigenUitkomst = z.infer<typeof RekeningWijzigenUitkomstSchema>;

export const CategoriseerInvoerSchema = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Elke transactie hooguit één keer'),
  /** De categorie om te zetten; `null` haalt de categorie weg. */
  categorie: z.string().min(1).nullable(),
});
export type CategoriseerInvoer = z.infer<typeof CategoriseerInvoerSchema>;

export const CategoriseerUitkomstSchema = z.object({
  /** Het nummer van deze wijziging, waarmee je hem kunt terugdraaien; `null` als er niets te wijzigen viel. */
  groep: z.string().nullable(),
  /** Aantal transacties dat echt veranderd is. */
  aantal: z.number().int(),
  /** Aantal dat de gevraagde categorie al had: dat blijft ongemoeid. */
  ongewijzigd: z.number().int(),
});
export type CategoriseerUitkomst = z.infer<typeof CategoriseerUitkomstSchema>;

/** De tekst waarop een regel zoekt in wat de bank als tegenpartij doorgeeft. */
const RegelTekstSchema = z.string().trim().min(2).max(80);

/** Transacties markeren als eenmalig (of dat weghalen): het label `#eenmalig` in hun notitie in Actual. */
export const EenmaligInvoerSchema = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Elke transactie hooguit één keer'),
  eenmalig: z.boolean(),
});
export type EenmaligInvoer = z.infer<typeof EenmaligInvoerSchema>;

/** Transacties buiten inkomen en uitgaven houden (of dat weghalen): het label `#nietmeetellen` in hun notitie. */
export const MeetellenInvoerSchema = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Elke transactie hooguit één keer'),
  meetellen: z.boolean(),
});
export type MeetellenInvoer = z.infer<typeof MeetellenInvoerSchema>;

export const RegelVoorbeeldInvoerSchema = z.object({
  tekst: RegelTekstSchema,
  categorie: z.string().min(1),
});
export type RegelVoorbeeldInvoer = z.infer<typeof RegelVoorbeeldInvoerSchema>;

/** Wat een regel zou raken, zodat je kunt zien wat je doet voordat je het doet. */
export const RegelVoorbeeldSchema = z.object({
  tekst: z.string(),
  categorieId: z.string(),
  categorie: z.string(),
  /** Bestaande transacties waarvan de bankomschrijving de tekst bevat en die een categorie kunnen krijgen. */
  totaal: z.number().int(),
  zonderCategorie: z.number().int(),
  /** Hebben al een andere categorie: die blijft staan tenzij je kiest ze te overschrijven. */
  anders: z.number().int(),
  gelijk: z.number().int(),
  /** Bevatten de tekst maar kunnen geen categorie krijgen (overboekingen, rekeningen buiten budget). */
  overgeslagen: z.number().int(),
  /** De nieuwste raakvlakken, om te herkennen wat je raakt. */
  voorbeelden: z.array(TransactieSchema),
  /** Er is al een regel met precies deze tekst. */
  bestaandeRegel: z.object({ id: z.string(), categorie: z.string().nullable() }).nullable(),
  /** Bestaande regels (elke vorm) die al minstens één van deze transacties raken. */
  overlap: z.array(z.object({ id: z.string(), beschrijving: z.string(), categorie: z.string().nullable() })),
});
export type RegelVoorbeeld = z.infer<typeof RegelVoorbeeldSchema>;

export const ToepassenSchema = z.enum(['geen', 'zonder-categorie', 'alles']);
export type Toepassen = z.infer<typeof ToepassenSchema>;

export const RegelMakenInvoerSchema = z.object({
  tekst: RegelTekstSchema,
  categorie: z.string().min(1),
  /** Wat er met bestaande transacties gebeurt: niets, alleen wat nog geen categorie heeft, of alles wat de tekst bevat. */
  toepassen: ToepassenSchema,
});
export type RegelMakenInvoer = z.infer<typeof RegelMakenInvoerSchema>;

export const RegelMakenUitkomstSchema = z.object({
  /** De nieuwe regel; `null` als er al een regel met deze tekst was. */
  regelId: z.string().nullable(),
  groep: z.string().nullable(),
  /** Aantal bestaande transacties dat een categorie kreeg. */
  ingedeeld: z.number().int(),
});
export type RegelMakenUitkomst = z.infer<typeof RegelMakenUitkomstSchema>;

/* ── Rekeningindeling ──────────────────────────────────────────────────── */

/**
 * De rol van een rekening: betaalrekening, spaarpot, de creditcard, verborgen
 * (alleen bron, telt niet mee), of automatisch (buiten budget: pensioen en
 * beleggen bij een positief saldo, schuld bij een negatief; binnen budget: overig).
 */
export const RekeningRolSchema = z.enum(['betalen', 'sparen', 'kaart', 'verborgen', 'automatisch']);
export type RekeningRol = z.infer<typeof RekeningRolSchema>;

export const IndelingSchema = z.object({
  /** `standaard` zolang je niets hebt bewaard; dan geldt de indeling uit de code. */
  bron: z.enum(['standaard', 'app']),
  /** Open rekeningen: eerst betalen, sparen en de creditcard in hun volgorde, dan de rest op naam. */
  rekeningen: z.array(
    z.object({
      id: z.string(),
      naam: z.string(),
      rol: RekeningRolSchema,
      buitenBudget: z.boolean(),
      saldo: CentenSchema,
    }),
  ),
});
export type Indeling = z.infer<typeof IndelingSchema>;

/** De hele indeling in één keer; de volgorde in de lijsten is de volgorde op het scherm. */
export const IndelingInvoerSchema = z.object({
  betalen: z.array(z.string()).max(50),
  potten: z.array(z.string()).max(50),
  kaart: z.string().nullable(),
  verborgen: z.array(z.string()).max(50),
});
export type IndelingInvoer = z.infer<typeof IndelingInvoerSchema>;

/* ── Creditcard-export importeren ──────────────────────────────────────── */

export const KaartInvoerSchema = z.object({ inhoud: z.string().min(1).max(2_000_000) });
export type KaartInvoer = z.infer<typeof KaartInvoerSchema>;

const KaartRegelSchema = z.object({ datum: IsoDatumSchema, naam: z.string(), bedrag: CentenSchema });

/** Wat de import zou doen, zonder iets te wijzigen. */
export const KaartVoorbeeldSchema = z.object({
  rekening: z.string(),
  regels: z.number().int(),
  van: IsoDatumSchema.nullable(),
  tot: IsoDatumSchema.nullable(),
  /** Staan er al precies zo in (zelfde kenmerk): blijven ongemoeid. */
  aanwezig: z.number().int(),
  /** Komen erbij, oudste eerst. */
  nieuw: z.array(KaartRegelSchema),
  /** Worden gekoppeld aan een bestaande boeking zonder kenmerk (zelfde bedrag, binnen 7 dagen), meestal een aflossing. */
  gekoppeld: z.array(KaartRegelSchema.extend({ bestaand: KaartRegelSchema })),
  /** Fouten in het bestand of een verschil met Actual: dan kan importeren niet. */
  fouten: z.array(z.string()),
  /** Bevestigt bij importeren dat het om precies dit voorbeeld gaat. */
  sleutel: z.string(),
});
export type KaartVoorbeeld = z.infer<typeof KaartVoorbeeldSchema>;

export const KaartImportInvoerSchema = KaartInvoerSchema.extend({ sleutel: z.string().min(1).max(64) });
export type KaartImportInvoer = z.infer<typeof KaartImportInvoerSchema>;

export const KaartImportUitkomstSchema = z.object({
  groep: z.string(),
  toegevoegd: z.number().int(),
  gekoppeld: z.number().int(),
  /** Nieuwe boekingen die door een regel meteen een categorie kregen. */
  ingedeeld: z.number().int(),
});
export type KaartImportUitkomst = z.infer<typeof KaartImportUitkomstSchema>;

/* ── Categorieën opschonen ───────────────────────────────────────────────── */

/** De voorgestelde omzetting van de categorieën, met wat er gebeurt en wat het betekent. */
export const CategorieOmzettingSchema = z.object({
  /** Al gedaan: de huidige indeling is die van het voorstel. */
  klaar: z.boolean(),
  voor: z.object({ categorieen: z.number().int(), groepen: z.number().int() }),
  na: z.object({ categorieen: z.number().int(), groepen: z.number().int() }),
  /** Per nieuwe categorie: welke huidige erin opgaan, met het aantal transacties. */
  groepen: z.array(
    z.object({
      naam: z.string(),
      telt: z.enum(['inkomen', 'uitgave', 'vermogen', 'intern']),
      categorieen: z.array(
        z.object({
          naam: z.string(),
          van: z.array(z.object({ naam: z.string(), transacties: z.number().int() })),
        }),
      ),
    }),
  ),
  gevolgen: z.object({
    samengevoegd: z.number().int(),
    hernoemd: z.number().int(),
    transactiesVerplaatst: z.number().int(),
    regelsOmgezet: z.number().int(),
    begrotingenOpgeteld: z.number().int(),
    /** Gemiddelde uitgaven per maand over de laatste 12 volle maanden, nu en na de omzetting. */
    uitgavenPerMaand: z.object({ nu: CentenSchema, na: CentenSchema }),
    /** Categorieën die anders gaan tellen (uitgave ↔ niet), met hun gemiddelde per maand. */
    teltAnders: z.array(z.object({ naam: z.string(), van: z.string(), naar: z.string(), perMaand: CentenSchema })),
  }),
  fouten: z.array(z.string()),
  sleutel: z.string(),
});
export type CategorieOmzetting = z.infer<typeof CategorieOmzettingSchema>;

export const CategorieOmzettingInvoerSchema = z.object({ sleutel: z.string().min(1).max(64) });

export const CategorieOmzettingUitkomstSchema = z.object({
  groep: z.string(),
  stappen: z.number().int(),
  samengevoegd: z.number().int(),
  regelsOmgezet: z.number().int(),
});
export type CategorieOmzettingUitkomst = z.infer<typeof CategorieOmzettingUitkomstSchema>;

/* ── Regels beheren ──────────────────────────────────────────────────────── */

/** Eén regel uit Actual in gewone woorden, met wat ze raakt. */
export const RegelRijSchema = z.object({
  id: z.string(),
  /** Actual past regels toe in drie rondes: voor, normaal, na. */
  fase: z.enum(['voor', 'normaal', 'na']),
  beschrijving: z.string(),
  categorieId: z.string().nullable(),
  categorie: z.string().nullable(),
  /** De tekstvoorwaarde die je in de app kunt aanpassen; `null` voor andere vormen (die pas je aan in Actual). */
  bewerkbaar: z
    .object({
      veld: z.enum(['imported_payee', 'notes']),
      op: z.enum(['contains', 'matches']),
      waarde: z.string(),
    })
    .nullable(),
  /** Kan de app nagaan wat de regel raakt? */
  beoordeelbaar: z.boolean(),
  /** Een patroon dat Actual niet kan lezen raakt nooit iets. */
  geldig: z.boolean(),
  /** Bestaande transacties (die een categorie kunnen krijgen) die de regel raakt. */
  geraakt: z.number().int(),
  /** Daarvan in de laatste twaalf maanden. */
  recent: z.number().int(),
  laatste: IsoDatumSchema.nullable(),
  /** Geraakt, maar met een andere categorie dan de regel zet. */
  anders: z.number().int(),
});
export type RegelRij = z.infer<typeof RegelRijSchema>;

export const RegelsSchema = z.object({
  regels: z.array(RegelRijSchema),
  samenvatting: z.object({
    totaal: z.number().int(),
    nietRecent: z.number().int(),
    ongeldig: z.number().int(),
    nietBeoordeelbaar: z.number().int(),
  }),
});
export type Regels = z.infer<typeof RegelsSchema>;

/** Een tekstregel aanpassen of eerst proberen: wat zoekt ze, en welke categorie zet ze. */
export const RegelWijzigenInvoerSchema = z.object({
  op: z.enum(['contains', 'matches']),
  waarde: z.string().trim().min(2).max(500),
  categorie: z.string().min(1),
});
export type RegelWijzigenInvoer = z.infer<typeof RegelWijzigenInvoerSchema>;

export const RegelProefInvoerSchema = RegelWijzigenInvoerSchema.extend({
  /** De regel die je aanpast: telt niet mee als overlap. */
  id: z.string().nullable(),
});
export type RegelProefInvoer = z.infer<typeof RegelProefInvoerSchema>;

export const RegelProefSchema = z.object({
  geldig: z.boolean(),
  totaal: z.number().int(),
  zonderCategorie: z.number().int(),
  anders: z.number().int(),
  gelijk: z.number().int(),
  voorbeelden: z.array(TransactieSchema),
  overlap: RegelVoorbeeldSchema.shape.overlap,
});
export type RegelProef = z.infer<typeof RegelProefSchema>;

export const RegelWijzigingUitkomstSchema = z.object({ groep: z.string() });
export type RegelWijzigingUitkomst = z.infer<typeof RegelWijzigingUitkomstSchema>;

export const WijzigingGroepSchema = z.object({
  id: z.string(),
  tijd: TijdstipSchema,
  omschrijving: z.string(),
  aantal: z.number().int(),
  regel: z.object({ id: z.string(), tekst: z.string(), categorie: z.string() }).nullable(),
  teruggedraaid: TijdstipSchema.nullable(),
});
export type WijzigingGroep = z.infer<typeof WijzigingGroepSchema>;

export const WijzigingenSchema = z.object({ groepen: z.array(WijzigingGroepSchema) });
export type Wijzigingen = z.infer<typeof WijzigingenSchema>;

export const TerugdraaiUitkomstSchema = z.object({
  teruggedraaid: z.number().int(),
  /** Intussen op een andere manier gewijzigd: die blijven zoals ze nu zijn. */
  overgeslagen: z.number().int(),
  regelVerwijderd: z.boolean(),
});
export type TerugdraaiUitkomst = z.infer<typeof TerugdraaiUitkomstSchema>;

/** Nakijken: transacties met "Te beoordelen" (of zonder categorie), met een voorstel uit je eigen geschiedenis. */
export const LokaalVoorstelSchema = z.object({
  categorieId: z.string(),
  categorie: z.string(),
  /** Zo vaak kreeg dezelfde tegenpartij (in dezelfde richting) eerder deze categorie… */
  keer: z.number().int(),
  /** …van zoveel keer dat ze eerder voorkwam. */
  van: z.number().int(),
});
export type LokaalVoorstel = z.infer<typeof LokaalVoorstelSchema>;

export const NakijkItemSchema = z.object({
  transactie: TransactieSchema,
  lokaal: LokaalVoorstelSchema.nullable(),
});
export type NakijkItem = z.infer<typeof NakijkItemSchema>;

export const NakijkPeriodeSchema = z.enum(['recent', 'alles']);
export type NakijkPeriode = z.infer<typeof NakijkPeriodeSchema>;

export const NakijkenSchema = z.object({
  periode: NakijkPeriodeSchema,
  /** Vanaf deze datum bij `recent`. */
  sinds: IsoDatumSchema.nullable(),
  totaal: z.number().int(),
  items: z.array(NakijkItemSchema),
});
export type Nakijken = z.infer<typeof NakijkenSchema>;

export const NakijkVraagSchema = z.object({ periode: NakijkPeriodeSchema.default('recent') });
export type NakijkVraag = z.input<typeof NakijkVraagSchema>;

/** Inzicht: waar het geld de afgelopen volle maanden heen ging, vergeleken met dezelfde maanden een jaar eerder. */
export const InzichtPeriodeSchema = z.enum(['3m', '6m', '12m']);
export type InzichtPeriode = z.infer<typeof InzichtPeriodeSchema>;
export const InzichtVraagSchema = z.object({ periode: InzichtPeriodeSchema.default('12m') });

export const InzichtSignaalSchema = z.enum(['groot', 'gestegen', 'nieuw', 'gedaald', 'onbekend']);
export type InzichtSignaal = z.infer<typeof InzichtSignaalSchema>;

const InzichtPostSchema = z.object({
  id: z.string(),
  naam: z.string(),
  /** Uitgegeven in de twaalf maanden (min terugbetalingen), in centen. */
  totaal: z.number().int(),
  perMaand: z.number().int(),
  /** Deel van alle uitgaven, en van het inkomen (0–1; `null` zonder inkomen). */
  aandeelUitgaven: z.number(),
  aandeelInkomen: z.number().nullable(),
  /** Dezelfde post in de twaalf maanden daarvoor; `null` als er toen nog geen gegevens waren. */
  vorig: z.number().int().nullable(),
  vorigPerMaand: z.number().int().nullable(),
  aantal: z.number().int(),
  signalen: z.array(InzichtSignaalSchema),
});
export type InzichtPost = z.infer<typeof InzichtPostSchema>;

export const InzichtSchema = z.object({
  periode: InzichtPeriodeSchema,
  /** Aantal volle maanden in de periode (minder als de gegevens later beginnen). */
  maanden: z.number().int(),
  van: IsoDatumSchema,
  tot: IsoDatumSchema,
  vorigVan: IsoDatumSchema,
  vorigTot: IsoDatumSchema,
  /** Waren er gegevens over de hele vorige periode? Anders zegt "nieuw" of "gestegen" weinig. */
  vorigVolledig: z.boolean(),
  inkomen: z.object({ totaal: z.number().int(), perMaand: z.number().int(), vorig: z.number().int().nullable() }),
  uitgaven: z.object({ totaal: z.number().int(), perMaand: z.number().int(), vorig: z.number().int().nullable() }),
  over: z.object({ totaal: z.number().int(), perMaand: z.number().int(), spaarquote: z.number().nullable() }),
  /** Aflossingen op schulden: een uitgave, maar ze maken je schuld kleiner. */
  aflossingen: z.object({ totaal: z.number().int(), perMaand: z.number().int() }),
  /** "Te beoordelen" en contant geld: uitgaven zonder bekende bestemming. */
  onbekend: z.object({ totaal: z.number().int(), perMaand: z.number().int(), aandeel: z.number() }),
  /** Hetzelfde voor het jaar ervoor: veel onbekend daar maakt elke vergelijking met vorig jaar onzeker. */
  vorigOnbekend: z.object({ perMaand: z.number().int(), aandeel: z.number() }).nullable(),
  /** Eenmalig gemarkeerde uitgaven in de periode (die zitten in de totalen). */
  eenmalig: z.object({ totaal: z.number().int(), aantal: z.number().int() }),
  groepen: z.array(InzichtPostSchema.extend({ categorieen: z.array(InzichtPostSchema) })),
  /** De balans van vandaag, en wat je bezit aan inkomen oplevert tegenover je vaste lasten. */
  balans: z.object({
    bezit: CentenSchema,
    schuld: CentenSchema,
    netto: CentenSchema,
    bezitDelen: z.array(DeelSchema),
    schuldDelen: z.array(DeelSchema),
    /** Rente en dividend over de twaalf maanden, per maand gemiddeld. */
    inkomenUitBezitPerMaand: z.number().int(),
    /** Salaris over de twaalf maanden, per maand gemiddeld. */
    inkomenUitWerkPerMaand: z.number().int(),
    /** Bevestigde en herkende vaste uitgaven per maand (Terugkerend), zonder sparen. */
    vasteLastenPerMaand: z.number().int(),
    /** Welk deel van de vaste lasten het inkomen uit bezit dekt (0–1); `null` zonder vaste lasten. */
    dekking: z.number().nullable(),
  }),
});
export type Inzicht = z.infer<typeof InzichtSchema>;

/** Een uitgavencategorie toevoegen, in een bestaande groep of in een nieuwe groep met deze naam. */
export const CategorieMakenInvoerSchema = z.object({
  naam: z.string().trim().min(2).max(40),
  groep: z.string().trim().min(2).max(40),
});
export type CategorieMakenInvoer = z.infer<typeof CategorieMakenInvoerSchema>;

export const CategorieMakenUitkomstSchema = z.object({
  /** Het nummer van deze wijziging, waarmee je haar kunt terugdraaien. */
  groep: z.string(),
  id: z.string(),
  naam: z.string(),
  groepNaam: z.string(),
  groepNieuw: z.boolean(),
});
export type CategorieMakenUitkomst = z.infer<typeof CategorieMakenUitkomstSchema>;

/** Wat er aan een categorie hangt, voordat je haar samenvoegt. */
export const CategorieGebruikSchema = z.object({
  id: z.string(),
  naam: z.string(),
  transacties: z.number().int(),
  regels: z.number().int(),
  /** Maanden met een begroot bedrag: dat blijft bij de verborgen categorie staan. */
  begroteMaanden: z.number().int(),
});
export type CategorieGebruik = z.infer<typeof CategorieGebruikSchema>;

export const CategorieSamenvoegenInvoerSchema = z.object({ naar: z.string().min(1) });
export type CategorieSamenvoegenInvoer = z.infer<typeof CategorieSamenvoegenInvoerSchema>;

export const CategorieSamenvoegenUitkomstSchema = z.object({
  groep: z.string(),
  transacties: z.number().int(),
  regels: z.number().int(),
});
export type CategorieSamenvoegenUitkomst = z.infer<typeof CategorieSamenvoegenUitkomstSchema>;
