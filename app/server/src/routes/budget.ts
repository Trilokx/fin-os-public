import {
  BudgetConceptInvoerSchema,
  BudgetSchema,
  BudgetToepassenUitkomstSchema,
  BudgetVoorstelSchema,
  BudgetVraagSchema,
  FoutSchema,
} from '@finos/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Context } from '../context';
import { bouwBudget, budgetVoorstel, lagenMogelijk } from '../domein/budget';
import { HttpFout } from '../fout';
import { boekNu } from './hulp';

export const budgetRoutes: FastifyPluginAsyncZod<{ ctx: Context }> = async (app, { ctx }) => {
  const voorstel = () => budgetVoorstel(boekNu(ctx).boek, ctx.budgetConcept.lagen(), ctx.budgetConcept.bedragen());

  app.get(
    '/api/budget',
    { schema: { querystring: BudgetVraagSchema, response: { 200: BudgetSchema, 400: FoutSchema, 503: FoutSchema } } },
    async (req, reply) => reply.code(200).send(bouwBudget(boekNu(ctx).boek, req.query, ctx.budgetConcept.lagen())),
  );

  app.get(
    '/api/budget/voorstel',
    { schema: { response: { 200: BudgetVoorstelSchema, 503: FoutSchema } } },
    async (_req, reply) => reply.code(200).send(voorstel()),
  );

  // Het concept staat in de app-map; Actual verandert hier niet.
  app.post(
    '/api/budget/concept',
    {
      schema: {
        body: BudgetConceptInvoerSchema,
        response: { 200: BudgetVoorstelSchema, 400: FoutSchema, 503: FoutSchema },
      },
    },
    async (req, reply) => {
      const { boek } = boekNu(ctx);
      const categorie = boek.categorie(req.body.categorie);
      const mogelijk = categorie ? lagenMogelijk(boek, categorie) : [];
      if (!categorie || mogelijk.length === 0) throw new HttpFout(400, 'Deze categorie hoort niet in het budget.');
      if (req.body.laag && !mogelijk.includes(req.body.laag)) {
        throw new HttpFout(400, 'Deze laag past niet bij hoe de categorie nu telt.');
      }
      ctx.budgetConcept.zet(categorie.id, {
        ...(req.body.laag !== undefined ? { laag: req.body.laag } : {}),
        ...(req.body.bedrag !== undefined ? { bedrag: req.body.bedrag } : {}),
      });
      return reply.code(200).send(voorstel());
    },
  );

  // Dit schrijft wel naar Actual: via het Schrijver-pad, met log en terugdraaien.
  app.post(
    '/api/budget/toepassen',
    {
      schema: {
        body: z.object({}).strict(),
        response: { 200: BudgetToepassenUitkomstSchema, 409: FoutSchema, 502: FoutSchema, 503: FoutSchema },
      },
    },
    async (_req, reply) =>
      reply
        .code(200)
        .send(await ctx.schrijver.budgetToepassen(ctx.budgetConcept.lagen(), ctx.budgetConcept.bedragen())),
  );

  app.post(
    '/api/budget/concept/wissen',
    { schema: { body: z.object({}).strict(), response: { 200: BudgetVoorstelSchema, 503: FoutSchema } } },
    async (_req, reply) => {
      ctx.budgetConcept.wis();
      return reply.code(200).send(voorstel());
    },
  );
};
