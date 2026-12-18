import { DoelenSchema, DoelInvoerSchema, FoutSchema } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import type { Boek } from '../domein/boek';
import { bouwDoelen, doelId } from '../domein/doelen';
import { HttpFout } from '../fout';
import { boekNu } from './hulp';

export const doelenRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const huidige = (boek: Boek) => {
    const bewaard = ctx.doelen.alle();
    return bewaard
      ? { lijst: bewaard, bron: 'app' as const }
      : { lijst: ctx.doelenStart(boek).map((d) => ({ ...d, id: d.id ?? doelId(d.naam) })), bron: 'config' as const };
  };
  const nu = () => {
    const { boek } = boekNu(ctx);
    const { lijst, bron } = huidige(boek);
    return bouwDoelen(boek, lijst, bron);
  };

  app.get('/api/doelen', { schema: { response: { 200: DoelenSchema, 503: FoutSchema } } }, async (_req, reply) =>
    reply.code(200).send(nu()),
  );

  // Alleen in de app-map; Actual verandert hier niet.
  app.post(
    '/api/doelen',
    {
      schema: {
        body: DoelInvoerSchema,
        response: { 200: DoelenSchema, 400: FoutSchema, 404: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      const doel = req.body;
      if (doel.rekeningId !== null) {
        const rekening = boek.rekening(doel.rekeningId);
        if (!rekening || rekening.closed) throw new HttpFout(400, 'Die rekening bestaat niet (meer).');
      }
      if (doel.soort === 'aflossen' && doel.rekeningId === null) {
        throw new HttpFout(400, 'Een aflosdoel hoort bij een schuldrekening.');
      }
      const { lijst } = huidige(boek);
      let nieuw: typeof lijst;
      if (doel.id) {
        if (!lijst.some((d) => d.id === doel.id)) throw new HttpFout(404, 'Dat doel bestaat niet (meer).');
        nieuw = lijst.map((d) => (d.id === doel.id ? { ...doel, id: d.id } : d));
      } else {
        const basis = doelId(doel.naam);
        let id = basis;
        for (let i = 2; lijst.some((d) => d.id === id); i++) id = `${basis}-${i}`;
        nieuw = [...lijst, { ...doel, id }];
      }
      ctx.doelen.bewaar(nieuw);
      return reply.code(200).send(nu());
    },
  );

  app.post(
    '/api/doelen/:id/verwijderen',
    {
      schema: {
        params: z.object({ id: z.string().min(1).max(60) }),
        body: z.object({}).strict(),
        response: { 200: DoelenSchema, 404: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { lijst } = huidige(boekNu(ctx).boek);
      if (!lijst.some((d) => d.id === req.params.id)) throw new HttpFout(404, 'Dat doel bestaat niet (meer).');
      ctx.doelen.bewaar(lijst.filter((d) => d.id !== req.params.id));
      return reply.code(200).send(nu());
    },
  );
};
