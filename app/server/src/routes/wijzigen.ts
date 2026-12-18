/**
 * De routes waarmee de app iets in je administratie wijzigt. Ze staan achter
 * dezelfde beveiliging als alle schrijfroutes (`app.ts`): alleen vanuit de app
 * zelf, alleen JSON. Wat er echt gebeurt staat in `schrijven.ts`.
 */
import {
  CategorieGebruikSchema,
  CategorieMakenInvoerSchema,
  CategorieMakenUitkomstSchema,
  CategorieOmzettingInvoerSchema,
  CategorieOmzettingSchema,
  CategorieOmzettingUitkomstSchema,
  CategorieSamenvoegenInvoerSchema,
  CategorieSamenvoegenUitkomstSchema,
  CategoriseerInvoerSchema,
  CategoriseerUitkomstSchema,
  EenmaligInvoerSchema,
  FoutSchema,
  KaartImportInvoerSchema,
  KaartImportUitkomstSchema,
  KaartInvoerSchema,
  KaartVoorbeeldSchema,
  MeetellenInvoerSchema,
  RegelMakenInvoerSchema,
  RegelMakenUitkomstSchema,
  RegelProefInvoerSchema,
  RegelProefSchema,
  RegelsSchema,
  RegelVoorbeeldInvoerSchema,
  RegelVoorbeeldSchema,
  RegelWijzigenInvoerSchema,
  RegelWijzigingUitkomstSchema,
  RekeningMakenInvoerSchema,
  RekeningNaamInvoerSchema,
  RekeningStandInvoerSchema,
  RekeningWijzigenUitkomstSchema,
  TerugdraaiUitkomstSchema,
  WijzigingenSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { boekNu } from './hulp';

const FOUTEN = { 400: FoutSchema, 404: FoutSchema, 409: FoutSchema, 502: FoutSchema, 503: FoutSchema } as const;

export const wijzigRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const rekeningParams = z.object({ id: z.string().min(1) });
  const rekeningResponse = { 200: RekeningWijzigenUitkomstSchema, ...FOUTEN };
  app.post(
    '/api/rekeningen',
    {
      schema: { body: RekeningMakenInvoerSchema, response: rekeningResponse },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.maakRekening(req.body)),
  );
  app.patch(
    '/api/rekeningen/:id/naam',
    {
      schema: { params: rekeningParams, body: RekeningNaamInvoerSchema, response: rekeningResponse },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.wijzigRekeningNaam(req.params.id, req.body.naam)),
  );
  app.post(
    '/api/rekeningen/:id/stand',
    {
      schema: { params: rekeningParams, body: RekeningStandInvoerSchema, response: rekeningResponse },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.werkRekeningStandBij(req.params.id, req.body)),
  );
  app.post(
    '/api/rekeningen/:id/sluiten',
    {
      schema: { params: rekeningParams, body: z.object({}).strict(), response: rekeningResponse },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.sluitRekening(req.params.id)),
  );

  app.post(
    '/api/categoriseer',
    { schema: { body: CategoriseerInvoerSchema, response: { 200: CategoriseerUitkomstSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.categoriseer(req.body.ids, req.body.categorie)),
  );

  app.post(
    '/api/eenmalig',
    { schema: { body: EenmaligInvoerSchema, response: { 200: CategoriseerUitkomstSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.zetEenmalig(req.body)),
  );

  app.post(
    '/api/meetellen',
    { schema: { body: MeetellenInvoerSchema, response: { 200: CategoriseerUitkomstSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.zetMeetellen(req.body)),
  );

  app.post(
    '/api/regels/voorbeeld',
    { schema: { body: RegelVoorbeeldInvoerSchema, response: { 200: RegelVoorbeeldSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.regelVoorbeeld(req.body.tekst, req.body.categorie)),
  );

  app.post(
    '/api/regels',
    { schema: { body: RegelMakenInvoerSchema, response: { 200: RegelMakenUitkomstSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.maakRegel(req.body)),
  );

  app.get('/api/regels', { schema: { response: { 200: RegelsSchema, ...FOUTEN } } }, async (_req, reply) =>
    reply.code(200).send(await ctx.schrijver.regels(boekNu(ctx).boek)),
  );

  // Alleen lezen, maar met een body: daarom POST (en dus dezelfde beveiliging als de schrijfroutes).
  app.post(
    '/api/regels/proef',
    { schema: { body: RegelProefInvoerSchema, response: { 200: RegelProefSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.regelProef(boekNu(ctx).boek, req.body)),
  );

  app.post(
    '/api/regels/:id/wijzigen',
    {
      schema: {
        params: z.object({ id: z.string().min(1).max(100) }),
        body: RegelWijzigenInvoerSchema,
        response: { 200: RegelWijzigingUitkomstSchema, ...FOUTEN },
      },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.wijzigRegel(req.params.id, req.body)),
  );

  app.post(
    '/api/regels/:id/verwijderen',
    {
      schema: {
        params: z.object({ id: z.string().min(1).max(100) }),
        body: z.object({}).strict(),
        response: { 200: RegelWijzigingUitkomstSchema, ...FOUTEN },
      },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.verwijderRegelUitActual(req.params.id)),
  );

  app.get(
    '/api/categorieen/voorstel',
    { schema: { response: { 200: CategorieOmzettingSchema, ...FOUTEN } } },
    async (_req, reply) => reply.code(200).send(await ctx.schrijver.categorieVoorbeeld()),
  );

  app.get(
    '/api/categorieen/:id/gebruik',
    { schema: { params: z.object({ id: z.string().min(1) }), response: { 200: CategorieGebruikSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.categorieGebruik(req.params.id)),
  );

  // Schrijft in Actual (via het wijzigingslog, terug te draaien): transacties en regels naar `naar`, `id` verborgen.
  app.post(
    '/api/categorieen/:id/samenvoegen',
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
        body: CategorieSamenvoegenInvoerSchema,
        response: { 200: CategorieSamenvoegenUitkomstSchema, ...FOUTEN },
      },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.voegCategorieSamen(req.params.id, req.body.naar)),
  );

  // Schrijft in Actual (via het wijzigingslog, terug te draaien zolang de categorie leeg is).
  app.post(
    '/api/categorieen',
    { schema: { body: CategorieMakenInvoerSchema, response: { 200: CategorieMakenUitkomstSchema, ...FOUTEN } } },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.maakCategorie(req.body.naam, req.body.groep)),
  );

  // Schrijft in Actual en is alleen met een herstelpunt terug te draaien: alleen met de sleutel van het getoonde voorstel.
  app.post(
    '/api/categorieen/omzetten',
    {
      schema: { body: CategorieOmzettingInvoerSchema, response: { 200: CategorieOmzettingUitkomstSchema, ...FOUTEN } },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.categorieenOmzetten(req.body.sleutel)),
  );

  // Een export is groter dan de standaardgrens van 1 MB toestaat.
  const KAART_LIMIET = 3 * 1024 * 1024;

  // Alleen lezen (Actual's import als proef), maar met een body: daarom POST.
  app.post(
    '/api/creditcard/voorbeeld',
    {
      bodyLimit: KAART_LIMIET,
      schema: { body: KaartInvoerSchema, response: { 200: KaartVoorbeeldSchema, ...FOUTEN } },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.kaartVoorbeeld(req.body.inhoud)),
  );

  app.post(
    '/api/creditcard/importeren',
    {
      bodyLimit: KAART_LIMIET,
      schema: { body: KaartImportInvoerSchema, response: { 200: KaartImportUitkomstSchema, ...FOUTEN } },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.kaartImporteren(req.body.inhoud, req.body.sleutel)),
  );

  app.get(
    '/api/wijzigingen',
    {
      schema: {
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }),
        response: { 200: WijzigingenSchema },
      },
    },
    async (req, reply) => reply.code(200).send(ctx.schrijver.wijzigingen(req.query.limit)),
  );

  app.post(
    '/api/wijzigingen/:id/terugdraaien',
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
        body: z.object({}).strict(),
        response: { 200: TerugdraaiUitkomstSchema, ...FOUTEN },
      },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.terugdraaien(req.params.id)),
  );
};
