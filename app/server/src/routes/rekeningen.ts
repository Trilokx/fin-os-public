import { FoutSchema, RekeningDetailSchema, RekeningenSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { bouwRekeningDetail, bouwRekeningen } from '../domein/rekeningpagina';
import { HttpFout } from '../fout';
import { boekNu } from './hulp';

export const rekeningenRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/rekeningen',
    { schema: { response: { 200: RekeningenSchema, 503: FoutSchema } } },
    async (_req, reply) => {
      const { boek, huidig, nu } = boekNu(ctx);
      return reply.code(200).send(bouwRekeningen(boek, ctx.omgeving(nu), huidig.geladen));
    },
  );

  app.get(
    '/api/rekeningen/:id',
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
        response: { 200: RekeningDetailSchema, 404: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { boek, huidig, nu } = boekNu(ctx);
      const detail = bouwRekeningDetail(boek, ctx.omgeving(nu), huidig.geladen, req.params.id);
      if (!detail) throw new HttpFout(404, 'Rekening niet gevonden');
      return reply.code(200).send(detail);
    },
  );
};
