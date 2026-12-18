import {
  FoutSchema,
  SchemaMakenInvoerSchema,
  SchemaMakenUitkomstSchema,
  TerugkerendSchema,
  TerugkerendStatusInvoerSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import { herkenTerugkerend } from '../domein/terugkerend';
import { boekNu } from './hulp';

export const terugkerendRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const nu = () => herkenTerugkerend(boekNu(ctx).boek, ctx.oordelen.alle());

  app.get(
    '/api/terugkerend',
    { schema: { response: { 200: TerugkerendSchema, 503: FoutSchema } } },
    async (_req, reply) => reply.code(200).send(nu()),
  );

  // Alleen in de app-map; Actual verandert hier niet.
  app.post(
    '/api/terugkerend/status',
    { schema: { body: TerugkerendStatusInvoerSchema, response: { 200: TerugkerendSchema, 503: FoutSchema } } },
    async (req, reply) => {
      ctx.oordelen.zet(req.body.sleutel, req.body.status);
      return reply.code(200).send(nu());
    },
  );

  // Schrijft in Actual (via het wijzigingslog, terug te draaien): een terugkerende post die zelf niets boekt.
  app.post(
    '/api/terugkerend/schema',
    {
      schema: {
        body: SchemaMakenInvoerSchema,
        response: {
          200: SchemaMakenUitkomstSchema,
          400: FoutSchema,
          404: FoutSchema,
          409: FoutSchema,
          502: FoutSchema,
          503: FoutSchema,
        },
      },
    },
    async (req, reply) => reply.code(200).send(await ctx.schrijver.maakSchema(req.body.sleutel, ctx.oordelen.alle())),
  );
};
