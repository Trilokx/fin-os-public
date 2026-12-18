import {
  FoutSchema,
  OptiesSchema,
  TransactieLijstSchema,
  TransactieSchema,
  TransactieVraagSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { bouwOpties } from '../domein/opties';
import { indexVan, OngeldigeCursor } from '../domein/transacties';
import { HttpFout } from '../fout';
import { boekNu } from './hulp';

export const transactieRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/transacties',
    {
      schema: {
        querystring: TransactieVraagSchema,
        response: { 200: TransactieLijstSchema, 400: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      try {
        return reply.code(200).send(indexVan(boek).zoek(req.query));
      } catch (e) {
        if (e instanceof OngeldigeCursor) throw new HttpFout(400, e.message);
        throw e;
      }
    },
  );

  app.get(
    '/api/transacties/:id',
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
        response: { 200: TransactieSchema, 404: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      const rij = indexVan(boek).rij(req.params.id);
      if (!rij) throw new HttpFout(404, 'Transactie niet gevonden');
      return reply.code(200).send(rij);
    },
  );

  app.get('/api/opties', { schema: { response: { 200: OptiesSchema, 503: FoutSchema } } }, async (_req, reply) => {
    const { boek } = boekNu(ctx);
    return reply.code(200).send(bouwOpties(boek));
  });
};
