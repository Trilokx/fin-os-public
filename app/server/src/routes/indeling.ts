import { FoutSchema, type Indeling, IndelingInvoerSchema, IndelingSchema, type RekeningRol } from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Context } from '../context';
import type { Boek } from '../domein/boek';
import { HttpFout } from '../fout';
import type { IndelingBestand } from '../indelingopslag';
import { boekNu } from './hulp';

/** De indeling zoals het scherm haar toont: elke open rekening met haar rol, in volgorde. */
export function indelingWeergave(boek: Boek, op: IndelingBestand, bron: Indeling['bron']): Indeling {
  const rol = new Map<string, RekeningRol>();
  for (const id of op.betalen) rol.set(id, 'betalen');
  for (const id of op.potten) rol.set(id, 'sparen');
  if (op.kaart) rol.set(op.kaart, 'kaart');
  for (const id of op.verborgen) rol.set(id, 'verborgen');
  const open = boek.rekeningen.filter((a) => !a.closed);
  const volgorde = [...op.betalen, ...op.potten, ...(op.kaart ? [op.kaart] : []), ...op.verborgen];
  const plek = (id: string) => {
    const i = volgorde.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return {
    bron,
    rekeningen: [...open]
      .sort((a, b) => plek(a.id) - plek(b.id) || a.name.localeCompare(b.name, 'nl'))
      .map((a) => ({
        id: a.id,
        naam: a.name,
        rol: rol.get(a.id) ?? 'automatisch',
        buitenBudget: a.offbudget,
        saldo: boek.saldo(a.id),
      })),
  };
}

export const indelingRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const nu = () => {
    const { boek } = boekNu(ctx);
    return indelingWeergave(boek, ctx.indeling.opId(boek.snapshot), ctx.indeling.bron);
  };

  app.get('/api/indeling', { schema: { response: { 200: IndelingSchema, 503: FoutSchema } } }, async (_req, reply) =>
    reply.code(200).send(nu()),
  );

  // Alleen in de app-map; Actual verandert hier niet.
  app.post(
    '/api/indeling',
    { schema: { body: IndelingInvoerSchema, response: { 200: IndelingSchema, 400: FoutSchema, 503: FoutSchema } } },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      const { betalen, potten, kaart, verborgen } = req.body;
      const alle = [...betalen, ...potten, ...(kaart ? [kaart] : []), ...verborgen];
      if (new Set(alle).size !== alle.length) throw new HttpFout(400, 'Een rekening kan maar één rol hebben.');
      for (const id of alle) {
        const a = boek.rekening(id);
        if (!a || a.closed) throw new HttpFout(400, 'Een van de rekeningen bestaat niet (meer) of is gesloten.');
      }
      ctx.indeling.bewaar({ betalen, potten, kaart, verborgen });
      return reply.code(200).send(nu());
    },
  );
};
