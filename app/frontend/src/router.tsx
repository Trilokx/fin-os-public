import { createRootRoute, createRoute, createRouter, type RouterHistory } from '@tanstack/react-router';
import { AppShell } from './components/shell/AppShell';
import { TransactieZoekSchema } from './lib/transactiefilter';
import { BudgetPage, BudgetZoekSchema } from './pages/budget/BudgetPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { DoelenPage } from './pages/doelen/DoelenPage';
import { CategorieenPage } from './pages/instellingen/CategorieenPage';
import { CreditcardPage } from './pages/instellingen/CreditcardPage';
import { IndelingPage } from './pages/instellingen/IndelingPage';
import { InstellingenPage } from './pages/instellingen/InstellingenPage';
import { RegelsPage } from './pages/instellingen/RegelsPage';
import { InzichtPage } from './pages/inzicht/InzichtPage';
import { KalenderPage } from './pages/kalender/KalenderPage';
import { KasstroomPage } from './pages/kasstroom/KasstroomPage';
import { KasstroomZoekSchema } from './pages/kasstroom/zoek';
import { NietGevonden } from './pages/NietGevonden';
import { NakijkenPage } from './pages/nakijken/NakijkenPage';
import { RapportenPage } from './pages/rapporten/RapportenPage';
import { RapportZoekSchema } from './pages/rapporten/zoek';
import { RekeningenPage } from './pages/rekeningen/RekeningenPage';
import { RekeningPage } from './pages/rekeningen/RekeningPage';
import { TerugkerendPage } from './pages/terugkerend/TerugkerendPage';
import { TransactiesPage } from './pages/transacties/TransactiesPage';

const root = createRootRoute({ component: AppShell, notFoundComponent: NietGevonden });

const dashboard = createRoute({ getParentRoute: () => root, path: '/', component: DashboardPage });

const rekeningen = createRoute({ getParentRoute: () => root, path: '/rekeningen', component: RekeningenPage });
const rekening = createRoute({ getParentRoute: () => root, path: '/rekeningen/$id', component: RekeningPage });
const transacties = createRoute({
  getParentRoute: () => root,
  path: '/transacties',
  // Filters en het geopende paneel staan in het adres; een onbruikbare waarde wordt genegeerd.
  validateSearch: (zoek) => TransactieZoekSchema.parse(zoek),
  component: TransactiesPage,
});

const kasstroom = createRoute({
  getParentRoute: () => root,
  path: '/kasstroom',
  validateSearch: (zoek) => KasstroomZoekSchema.parse(zoek),
  component: KasstroomPage,
});

const rapporten = createRoute({
  getParentRoute: () => root,
  path: '/rapporten',
  validateSearch: (zoek) => RapportZoekSchema.parse(zoek),
  component: RapportenPage,
});

const budget = createRoute({
  getParentRoute: () => root,
  path: '/budget',
  validateSearch: (zoek) => BudgetZoekSchema.parse(zoek),
  component: BudgetPage,
});
const nakijken = createRoute({ getParentRoute: () => root, path: '/nakijken', component: NakijkenPage });
const kalender = createRoute({ getParentRoute: () => root, path: '/kalender', component: KalenderPage });
const inzicht = createRoute({ getParentRoute: () => root, path: '/inzicht', component: InzichtPage });
const terugkerend = createRoute({ getParentRoute: () => root, path: '/terugkerend', component: TerugkerendPage });
const doelen = createRoute({ getParentRoute: () => root, path: '/doelen', component: DoelenPage });

const instellingen = createRoute({ getParentRoute: () => root, path: '/instellingen', component: InstellingenPage });
const regels = createRoute({ getParentRoute: () => root, path: '/instellingen/regels', component: RegelsPage });
const categorieen = createRoute({
  getParentRoute: () => root,
  path: '/instellingen/categorieen',
  component: CategorieenPage,
});
const creditcard = createRoute({
  getParentRoute: () => root,
  path: '/instellingen/creditcard',
  component: CreditcardPage,
});
const indeling = createRoute({
  getParentRoute: () => root,
  path: '/instellingen/rekeningen',
  component: IndelingPage,
});

const routeTree = root.addChildren([
  dashboard,
  rekeningen,
  rekening,
  transacties,
  nakijken,
  kasstroom,
  kalender,
  inzicht,
  budget,
  terugkerend,
  doelen,
  rapporten,
  instellingen,
  regels,
  indeling,
  creditcard,
  categorieen,
]);

/** Eén router voor de app, of (in tests) een met een eigen geschiedenis in het geheugen. */
export function maakRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
    // Onder /nieuw/ tijdens de overgang, daarna op de hoofdmap (zie vite.config.ts).
    basepath: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
    defaultPreload: 'intent',
    scrollRestoration: true,
  });
}

export const router = maakRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
