import {
  FoutSchema,
  RapportSchema,
  RapportVraagSchema,
  RapportWeergaveInvoerSchema,
  RapportWeergavenSchema,
  RapportWeergaveSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { bouwRapport, rapportCsv } from '../domein/rapport';
import { boekNu } from './hulp';

export const rapportRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/rapport',
    { schema: { querystring: RapportVraagSchema, response: { 200: RapportSchema, 400: FoutSchema, 503: FoutSchema } } },
    async (req, reply) => reply.code(200).send(bouwRapport(boekNu(ctx).boek, req.query)),
  );

  app.get(
    '/api/rapport.csv',
    { schema: { querystring: RapportVraagSchema, response: { 200: z.string(), 400: FoutSchema, 503: FoutSchema } } },
    async (req, reply) => {
      const r = bouwRapport(boekNu(ctx).boek, req.query);
      return reply
        .code(200)
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="rapport-${r.soort}-${r.van}-${r.tot}.csv"`)
        .header('Cache-Control', 'no-store')
        .send(rapportCsv(r));
    },
  );

  app.get('/api/rapporten/weergaven', { schema: { response: { 200: RapportWeergavenSchema } } }, async (_req, reply) =>
    reply.code(200).send({ weergaven: ctx.weergaven.alle() }),
  );

  app.post(
    '/api/rapporten/weergaven',
    {
      schema: {
        body: RapportWeergaveInvoerSchema,
        response: { 200: RapportWeergaveSchema, 400: FoutSchema, 409: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => reply.code(200).send(ctx.weergaven.bewaar(req.body)),
  );

  app.post(
    '/api/rapporten/weergaven/:id/verwijderen',
    {
      schema: {
        params: z.object({ id: z.string().min(1).max(40) }),
        body: z.object({}).strict(),
        response: { 200: RapportWeergavenSchema, 404: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      ctx.weergaven.verwijder(req.params.id);
      return reply.code(200).send({ weergaven: ctx.weergaven.alle() });
    },
  );
};
