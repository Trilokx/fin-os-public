import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { beveiligSchrijfroute, type Context } from './context';
import { HttpFout } from './fout';
import { budgetRoutes } from './routes/budget';
import { dashboardRoutes } from './routes/dashboard';
import { doelenRoutes } from './routes/doelen';
import { gezondRoutes } from './routes/gezond';
import { indelingRoutes } from './routes/indeling';
import { inzichtRoutes } from './routes/inzicht';
import { kasstroomRoutes } from './routes/kasstroom';
import { nakijkenRoutes } from './routes/nakijken';
import { rapportRoutes } from './routes/rapport';
import { rekeningenRoutes } from './routes/rekeningen';
import { terugkerendRoutes } from './routes/terugkerend';
import { transactieRoutes } from './routes/transacties';
import { wijzigRoutes } from './routes/wijzigen';

export interface AppOpties {
  logger?: boolean;
}

export async function bouwApp(ctx: Context, opties: AppOpties = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opties.logger ?? false, bodyLimit: 10_000 });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Cijfers zijn altijd van dit moment; nooit uit een cache van de browser.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  // Alles wat schrijft of ergens op reageert moet van de app zelf komen, als JSON.
  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD') return;
    beveiligSchrijfroute(req, ctx);
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ fout: 'Onbekend adres' }));
  app.setErrorHandler((error: FastifyError | HttpFout, req, reply) => {
    if (error instanceof HttpFout) return reply.code(error.status).send({ fout: error.message });
    if (hasZodFastifySchemaValidationErrors(error)) return reply.code(400).send({ fout: 'Ongeldige invoer' });
    if (isResponseSerializationError(error)) {
      // Een antwoord dat het contract niet haalt is een fout in de server, nooit iets om aan de gebruiker te tonen.
      req.log.error(error);
      return reply.code(500).send({ fout: 'Interne fout: het antwoord voldoet niet aan het contract' });
    }
    const status = 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (status >= 500) {
      req.log.error(error);
      return reply.code(status).send({ fout: 'Interne fout' });
    }
    return reply.code(status).send({ fout: error.message });
  });

  await app.register(gezondRoutes, { ctx });
  await app.register(dashboardRoutes, { ctx });
  await app.register(rekeningenRoutes, { ctx });
  await app.register(transactieRoutes, { ctx });
  await app.register(kasstroomRoutes, { ctx });
  await app.register(rapportRoutes, { ctx });
  await app.register(budgetRoutes, { ctx });
  await app.register(terugkerendRoutes, { ctx });
  await app.register(doelenRoutes, { ctx });
  await app.register(indelingRoutes, { ctx });
  await app.register(nakijkenRoutes, { ctx });
  await app.register(inzichtRoutes, { ctx });
  await app.register(wijzigRoutes, { ctx });
  return app;
}
