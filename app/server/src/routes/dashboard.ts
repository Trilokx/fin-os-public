import { DashboardSchema, FoutSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import { bouwDashboard } from '../domein/dashboard';
import { boekNu } from './hulp';

export const dashboardRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  app.get(
    '/api/dashboard',
    { schema: { response: { 200: DashboardSchema, 503: FoutSchema } } },
    async (_req, reply) => {
      const { boek, huidig, nu } = boekNu(ctx);
      return reply.code(200).send(
        bouwDashboard(boek, ctx.omgeving(nu), {
          versie: huidig.versie,
          geladen: huidig.geladen,
          ladenFout: ctx.gegevens.fout,
        }),
      );
    },
  );
};
