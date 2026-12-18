import { z } from 'zod';
import { ActualOmgevingSchema } from './bron/actual';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default('0.0.0.0'),
  FINOS_BRON: z.enum(['live', 'fixture']).default('live'),
  FINOS_APP_ORIGIN: z.string().optional(),
  FINOS_CONFIG_DIR: z.string().default('/config'),
  FINOS_AUDIT_DIR: z.string().default('/audit'),
  /** Waar de app haar eigen gegevens bewaart, zoals het wijzigingslog. Moet schrijfbaar zijn en in de back-up zitten. */
  FINOS_DATA_DIR: z.string().default('/data'),
  FINOS_NAAM: z.string().optional(),
  FINOS_VERVERS_SECONDEN: z.coerce.number().positive().default(300),
  /** Alleen voor de demo-stand: vaste kalenderdag, zodat tests altijd dezelfde cijfers zien. */
  FINOS_FIXTURE_VANDAAG: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type Bron =
  | { soort: 'fixture'; vandaag: string | undefined }
  | { soort: 'live'; actual: z.infer<typeof ActualOmgevingSchema> };

export interface Config {
  poort: number;
  host: string;
  /** De enige oorsprong waarvandaan schrijfroutes mogen worden aangeroepen. */
  toegestaneOrigin: string;
  configDir: string;
  auditDir: string;
  dataDir: string;
  naam: string | null;
  verversMs: number;
  bron: Bron;
}

export function leesConfig(env: NodeJS.ProcessEnv, argumenten: readonly string[] = []): Config {
  const e = EnvSchema.parse(env);
  const fixture = e.FINOS_BRON === 'fixture' || argumenten.includes('--fixture');
  return {
    poort: e.PORT,
    host: e.HOST,
    toegestaneOrigin: e.FINOS_APP_ORIGIN ?? (fixture ? 'http://localhost:5173' : 'https://localhost:5010'),
    configDir: e.FINOS_CONFIG_DIR,
    auditDir: e.FINOS_AUDIT_DIR,
    dataDir: e.FINOS_DATA_DIR,
    naam: e.FINOS_NAAM?.trim() || null,
    verversMs: e.FINOS_VERVERS_SECONDEN * 1000,
    bron: fixture
      ? { soort: 'fixture', vandaag: e.FINOS_FIXTURE_VANDAAG }
      : { soort: 'live', actual: ActualOmgevingSchema.parse(env) },
  };
}
