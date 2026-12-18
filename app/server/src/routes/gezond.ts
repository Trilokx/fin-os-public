import { FoutSchema, GezondheidSchema, GezondSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { bepaalGezondheid } from '../domein/gezondheid';
import { HttpFout } from '../fout';
import { boekNu } from './hulp';

/** Voor de healthcheck van de container en voor bewaking: 200 zodra er gegevens zijn, anders 503. */
export const gezondRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const stand = () => {
    const huidig = ctx.gegevens.huidig;
    return {
      ok: huidig !== null,
      fout: ctx.gegevens.fout,
      geladen: huidig?.geladen.toISOString() ?? null,
    };
  };

  app.get('/api/gezond', { schema: { response: { 200: GezondSchema, 503: GezondSchema } } }, async (_req, reply) => {
    const s = stand();
    return reply.code(s.ok ? 200 : 503).send(s);
  });

  /** Alle controles op de gegevens, ook wat goed is (Instellingen > Datagezondheid). */
  app.get(
    '/api/gezondheid',
    { schema: { response: { 200: GezondheidSchema, 503: FoutSchema } } },
    async (_req, reply) => {
      const { boek, huidig, nu } = boekNu(ctx);
      const regels = await ctx.schrijver
        .regels(boek)
        .then((r) => r.samenvatting)
        .catch(() => null);
      return reply.code(200).send(
        bepaalGezondheid({
          boek,
          omgeving: ctx.omgeving(nu),
          geladen: huidig.geladen,
          ladenFout: ctx.gegevens.fout,
          logProblemen: ctx.schrijver.logProblemen(),
          appBestanden: [
            { naam: 'terugkerend.json', probleem: ctx.oordelen.probleem },
            { naam: 'doelen.json', probleem: ctx.doelen.probleem },
            { naam: 'rapport-weergaven.json', probleem: ctx.weergaven.probleem },
            { naam: 'budget-concept.json', probleem: ctx.budgetConcept.probleem },
            { naam: 'indeling.json', probleem: ctx.indeling.probleem },
          ],
          regels,
        }),
      );
    },
  );

  /** Nu opnieuw synchroniseren met Actual en lezen. */
  app.post(
    '/api/vernieuw',
    { schema: { body: z.object({}), response: { 200: GezondSchema, 502: FoutSchema } } },
    async (_req, reply) => {
      try {
        await ctx.gegevens.ververs();
      } catch (e) {
        throw new HttpFout(502, `Verversen mislukt: ${e instanceof Error ? e.message : String(e)}`);
      }
      return reply.code(200).send(stand());
    },
  );
};
