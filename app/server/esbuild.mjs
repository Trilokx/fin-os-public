/**
 * Bundelt de server (en de gedeelde schema's) tot één bestand. Wat als
 * afhankelijkheid in package.json staat blijft extern en wordt in de image
 * geïnstalleerd; alleen onze eigen werkruimtepakketten gaan mee in de bundel.
 */
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pakket = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const extern = Object.keys(pakket.dependencies).filter((naam) => !naam.startsWith('@finos/'));

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  external: extern,
  logLevel: 'info',
});
