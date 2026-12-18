import {
  FoutSchema,
  KalenderSchema,
  KalenderVraagSchema,
  KasstroomSchema,
  KasstroomVraagSchema,
  VooruitblikSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import { maandVan } from '../domein/datum';
import { bouwKalender } from '../domein/kalender';
import { bouwKasstroom } from '../domein/kasstroom';
import { bouwVooruitblik } from '../domein/vooruitblik';
import { boekNu } from './hulp';

export const kasstroomRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/kasstroom',
    {
      schema: {
        querystring: KasstroomVraagSchema,
        response: { 200: KasstroomSchema, 400: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => reply.code(200).send(bouwKasstroom(boekNu(ctx).boek, req.query)),
  );

  app.get(
    '/api/kalender',
    { schema: { querystring: KalenderVraagSchema, response: { 200: KalenderSchema, 503: FoutSchema } } },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      return reply.code(200).send(bouwKalender(boek, ctx.oordelen.alle(), req.query.maand ?? maandVan(boek.vandaag)));
    },
  );

  app.get(
    '/api/vooruitblik',
    { schema: { response: { 200: VooruitblikSchema, 503: FoutSchema } } },
    async (_req, reply) => reply.code(200).send(bouwVooruitblik(boekNu(ctx).boek, ctx.oordelen.alle())),
  );
};
