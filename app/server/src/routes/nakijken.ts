import { FoutSchema, NakijkenSchema, NakijkVraagSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import { maandVan, plusMaanden } from '../domein/datum';
import { bouwGeschiedenis, teBeoordelen } from '../domein/nakijken';
import { maakRij } from '../domein/transacties';
import { boekNu } from './hulp';

/** Zoveel rijen hooguit in één lijst; de rest zie je na het indelen van deze. */
const MAX_RIJEN = 300;

export const nakijkenRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  // Alleen lezen. Overnemen gaat via POST /api/categoriseer (het bestaande schrijfpad, terug te draaien).
  app.get(
    '/api/nakijken',
    { schema: { querystring: NakijkVraagSchema, response: { 200: NakijkenSchema, 503: FoutSchema } } },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      const periode = req.query.periode;
      const sinds = periode === 'recent' ? `${plusMaanden(maandVan(boek.vandaag), -11)}-01` : null;
      const lijst = teBeoordelen(boek, sinds);
      const geschiedenis = bouwGeschiedenis(boek);
      return reply.code(200).send({
        periode,
        sinds,
        totaal: lijst.length,
        items: lijst
          .slice(0, MAX_RIJEN)
          .map((t) => ({ transactie: maakRij(boek, t), lokaal: geschiedenis.voorstel(t) })),
      });
    },
  );
};
