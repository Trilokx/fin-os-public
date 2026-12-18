import { FoutSchema, InzichtSchema, InzichtVraagSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import { bouwInzicht } from '../domein/inzicht';
import { boekNu } from './hulp';

export const inzichtRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/inzicht',
    { schema: { querystring: InzichtVraagSchema, response: { 200: InzichtSchema, 503: FoutSchema } } },
    async (req, reply) => reply.code(200).send(bouwInzicht(boekNu(ctx).boek, ctx.oordelen.alle(), req.query.periode)),
  );
};
