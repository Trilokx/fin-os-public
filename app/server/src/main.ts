/**
 * Opstartpunt van de app-server. Draait als container naast Actual; nginx
 * stuurt https://localhost:5010/api/ hierheen.
 *
 * Met `--fixture` (of FINOS_BRON=fixture) draait hij op verzonnen gegevens,
 * zonder Actual: voor ontwikkelen, de demo-stand en de end-to-end-tests.
 */
import path from 'node:path';
import { bouwApp } from './app';
import { LiveActual } from './bron/actual';
import { FixtureBron, fixtureDoelen, fixtureOmgeving } from './bron/fixture';
import { BudgetConcept } from './budgetconcept';
import { leesConfig } from './config';
import type { Context } from './context';
import { DoelenOpslag } from './doelenopslag';
import { amsterdamseDatum } from './domein/datum';
import { leesDoelenCsv } from './domein/doelen';
import { Gegevens } from './gegevens';
import { IndelingOpslag } from './indelingopslag';
import { laadOmgeving } from './omgeving';
import { TerugkerendOordelen } from './oordelen';
import { Schrijver } from './schrijven';
import { RapportWeergaven } from './weergaven';
import { Wijzigingslog } from './wijzigingslog';

const config = leesConfig(process.env, process.argv.slice(2));

// De demo-stand mag een vaste kalenderdag hebben, zodat tests dezelfde cijfers zien.
const vast =
  config.bron.soort === 'fixture' && config.bron.vandaag ? new Date(`${config.bron.vandaag}T12:00:00+02:00`) : null;
const nu = () => vast ?? new Date();

const bron =
  config.bron.soort === 'fixture'
    ? new FixtureBron({ vandaag: amsterdamseDatum(nu()) })
    : new LiveActual({
        serverURL: config.bron.actual.ACTUAL_SERVER_URL,
        sessionToken: config.bron.actual.ACTUAL_SESSION_TOKEN,
        dataDir: config.bron.actual.ACTUAL_DATA_DIR,
        budgetId: config.bron.actual.ACTUAL_BUDGET_ID,
        wachtwoord: config.bron.actual.ACTUAL_ENCRYPTION_PASSWORD,
      });

const gegevens = new Gegevens(bron, {
  verversMs: config.verversMs,
  nu,
  log: (bericht, fout) => console.error(bericht, fout instanceof Error ? fout.message : fout),
});

// De demo-stand houdt het log in het geheugen; de echte app bewaart het naast haar andere gegevens.
const log = new Wijzigingslog(
  config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'wijzigingen.jsonl'),
  nu,
);

const weergaven = new RapportWeergaven(
  config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'rapport-weergaven.json'),
  nu,
);
if (weergaven.probleem) console.error(weergaven.probleem);
const budgetConcept = new BudgetConcept(
  config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'budget-concept.json'),
);
if (budgetConcept.probleem) console.error(budgetConcept.probleem);
const oordelen = new TerugkerendOordelen(
  config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'terugkerend.json'),
);
if (oordelen.probleem) console.error(oordelen.probleem);
const indeling = new IndelingOpslag(
  config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'indeling.json'),
);
if (indeling.probleem) console.error(indeling.probleem);
const doelen = new DoelenOpslag(config.bron.soort === 'fixture' ? null : path.join(config.dataDir, 'doelen.json'));
if (doelen.probleem) console.error(doelen.probleem);

const ctx: Context = {
  gegevens,
  weergaven,
  budgetConcept,
  oordelen,
  doelen,
  doelenStart:
    config.bron.soort === 'fixture'
      ? fixtureDoelen
      : (boek) => leesDoelenCsv(path.join(config.configDir, 'doelen.csv'), boek),
  indeling,
  schrijver: new Schrijver({ bron, gegevens, log, nu, indeling: (s) => indeling.voor(s) }),
  nu,
  omgeving:
    config.bron.soort === 'fixture'
      ? fixtureOmgeving
      : (moment) =>
          laadOmgeving({
            configDir: config.configDir,
            auditDir: config.auditDir,
            nu: moment,
            indeling: indeling.voor(gegevens.huidig?.snapshot),
            naam: config.naam,
          }),
  toegestaneOrigin: config.toegestaneOrigin,
  configDir: config.configDir,
  auditDir: config.auditDir,
};

const app = await bouwApp(ctx, { logger: true });
await app.listen({ port: config.poort, host: config.host });

// Luisteren kan meteen; de eerste keer laden duurt even en een storing bij het
// starten mag de server niet stoppen (de routes melden dan 503 met de reden).
void gegevens.start();

for (const signaal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signaal, () => {
    gegevens.stop();
    void app.close().then(() => process.exit(0));
  });
}
