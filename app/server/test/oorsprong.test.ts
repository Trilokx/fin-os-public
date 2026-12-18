import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { beveiligSchrijfroute, type Context } from '../src/context';

const verzoek = (origin: string | undefined) =>
  ({ headers: { origin, 'content-type': 'application/json' } }) as unknown as FastifyRequest;
const ctx = (toegestaneOrigin: string) => ({ toegestaneOrigin }) as Context;

describe('schrijfroutes alleen vanuit de app zelf', () => {
  it('staat elke oorsprong uit de lijst toe, en geen andere', () => {
    const c = ctx('https://localhost:5010, https://finos.tailnet.ts.net');
    expect(() => beveiligSchrijfroute(verzoek('https://localhost:5010'), c)).not.toThrow();
    expect(() => beveiligSchrijfroute(verzoek('https://finos.tailnet.ts.net'), c)).not.toThrow();
    expect(() => beveiligSchrijfroute(verzoek('https://evil.example'), c)).toThrow('Niet toegestaan');
    expect(() => beveiligSchrijfroute(verzoek(undefined), c)).toThrow('Niet toegestaan');
    // Een deel van een toegestane oorsprong is niet genoeg.
    expect(() => beveiligSchrijfroute(verzoek('https://localhost'), c)).toThrow('Niet toegestaan');
  });
});
