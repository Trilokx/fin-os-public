import type {
  BudgetVraag,
  InzichtPeriode,
  KasstroomVraag,
  NakijkPeriode,
  RapportVraag,
  TransactieVraag,
} from '@finos/shared';
import {
  keepPreviousData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  haalBudget,
  haalBudgetVoorstel,
  haalCategorieVoorstel,
  haalDashboard,
  haalDoelen,
  haalGezondheid,
  haalIndeling,
  haalInzicht,
  haalKalender,
  haalKasstroom,
  haalNakijken,
  haalOpties,
  haalRapport,
  haalRegels,
  haalRekening,
  haalRekeningen,
  haalTerugkerend,
  haalTransactie,
  haalTransacties,
  haalVooruitblik,
  haalWijzigingen,
  vernieuwGegevens,
} from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // De server ververst zelf elke vijf minuten; een minuut oud is vers genoeg.
      staleTime: 60_000,
      refetchOnWindowFocus: true,
      retry: (aantal, fout) => aantal < 2 && !(fout instanceof Error && 'status' in fout && fout.status === 503),
    },
  },
});

export const SLEUTELS = {
  dashboard: ['dashboard'] as const,
  rekeningen: ['rekeningen'] as const,
  rekening: (id: string) => ['rekening', id] as const,
  opties: ['opties'] as const,
  transacties: (vraag: TransactieVraag) => ['transacties', vraag] as const,
  transactie: (id: string) => ['transactie', id] as const,
  wijzigingen: ['wijzigingen'] as const,
  kasstroom: (vraag: KasstroomVraag) => ['kasstroom', vraag] as const,
  rapport: (vraag: RapportVraag) => ['rapport', vraag] as const,
  budget: (vraag: BudgetVraag) => ['budget', vraag] as const,
  budgetVoorstel: ['budget', 'voorstel'] as const,
  terugkerend: ['terugkerend'] as const,
  doelen: ['doelen'] as const,
  gezondheid: ['gezondheid'] as const,
  vooruitblik: ['vooruitblik'] as const,
  regels: ['regels'] as const,
  indeling: ['indeling'] as const,
  categorieVoorstel: ['categorie-voorstel'] as const,
  nakijken: (periode: NakijkPeriode) => ['nakijken', periode] as const,
  inzicht: ['inzicht'] as const,
  kalender: (maand: string | undefined) => ['kalender', maand ?? 'nu'] as const,
  inzichtPeriode: (periode: InzichtPeriode) => ['inzicht', periode] as const,
};

/** Na een storing elke vijf seconden opnieuw, anders elke minuut: het scherm herstelt vanzelf. */
const herstelInterval = (query: { state: { status: string } }) => (query.state.status === 'error' ? 5_000 : 60_000);

/** De cijfers van het Dashboard. */
export function useDashboard() {
  return useQuery({ queryKey: SLEUTELS.dashboard, queryFn: haalDashboard, refetchInterval: herstelInterval });
}

/** Alle rekeningen met saldi, bankstatus en verloop. */
export function useRekeningen() {
  return useQuery({ queryKey: SLEUTELS.rekeningen, queryFn: haalRekeningen, refetchInterval: herstelInterval });
}

/** Eén rekening met haar verloop. */
export function useRekening(id: string) {
  return useQuery({
    queryKey: SLEUTELS.rekening(id),
    queryFn: () => haalRekening(id),
    refetchInterval: herstelInterval,
    // Een rekening die niet bestaat wordt niet opnieuw geprobeerd.
    retry: (aantal, fout) =>
      aantal < 2 && !(fout instanceof Error && 'status' in fout && [404, 503].includes(fout.status as number)),
  });
}

/** De keuzes voor filters en de categoriekiezer; ze veranderen zelden. */
export function useOpties() {
  return useQuery({ queryKey: SLEUTELS.opties, queryFn: haalOpties, staleTime: 5 * 60_000 });
}

/**
 * De transacties bij een filter, per pagina. Bladeren gebeurt vanzelf tijdens
 * het scrollen; verversen op de achtergrond staat uit, want dat zou alle
 * geladen pagina's opnieuw ophalen. Na een wijziging gaat de lijst wel opnieuw.
 */
export function useTransacties(vraag: TransactieVraag) {
  return useInfiniteQuery({
    queryKey: SLEUTELS.transacties(vraag),
    queryFn: ({ pageParam }) => haalTransacties({ ...vraag, ...(pageParam ? { cursor: pageParam } : {}), limit: 100 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (laatste) => laatste.volgende ?? undefined,
    // Bij een ander filter blijft de vorige lijst staan tot de nieuwe er is: geen flits van grijze blokken.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
}

/** De laatste paar transacties bij een filter, zonder verder bladeren: voor de pagina van een rekening. */
export function useRecenteTransacties(vraag: TransactieVraag, limit: number) {
  return useQuery({
    queryKey: ['transacties', 'recent', vraag, limit] as const,
    queryFn: () => haalTransacties({ ...vraag, limit }),
  });
}

/** Eén transactie, bijvoorbeeld als het detailpaneel opent vanuit een adres. */
export function useTransactie(id: string | undefined) {
  return useQuery({
    queryKey: SLEUTELS.transactie(id ?? ''),
    queryFn: () => haalTransactie(id ?? ''),
    enabled: Boolean(id),
    retry: false,
  });
}

/** Binnen en uit per periode met verdeling en sankey; bij een ander bereik blijft het vorige staan tot het nieuwe er is. */
export function useKasstroom(vraag: KasstroomVraag) {
  return useQuery({
    queryKey: SLEUTELS.kasstroom(vraag),
    queryFn: () => haalKasstroom(vraag),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

/** Een rapport; bij een andere keuze blijft het vorige staan tot het nieuwe er is. */
export function useRapport(vraag: RapportVraag) {
  const { weergave: _weergave, ...cijfers } = vraag;
  return useQuery({
    queryKey: SLEUTELS.rapport(cijfers),
    queryFn: () => haalRapport(cijfers),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

/** Het budget over 1 tot 5 maanden; bij een andere keuze blijft het vorige staan tot het nieuwe er is. */
export function useBudget(vraag: BudgetVraag) {
  return useQuery({
    queryKey: SLEUTELS.budget(vraag),
    queryFn: () => haalBudget(vraag),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

/** Het voorstel voor een schoon budget, met jouw concept erin. */
export function useBudgetVoorstel() {
  return useQuery({ queryKey: SLEUTELS.budgetVoorstel, queryFn: haalBudgetVoorstel });
}

/** Herkende terugkerende betalingen en inkomsten, met de komende 30 dagen. */
/** De kalender van een maand; zonder maand de huidige. */
export function useKalender(maand: string | undefined) {
  return useQuery({
    queryKey: SLEUTELS.kalender(maand),
    queryFn: () => haalKalender(maand),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

/** Waar het geld heen ging: twaalf maanden naast de twaalf daarvoor. */
export function useInzicht(periode: InzichtPeriode) {
  return useQuery({
    queryKey: SLEUTELS.inzichtPeriode(periode),
    queryFn: () => haalInzicht(periode),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

/** Wat nog een categorie nodig heeft, met voorstellen. */
export function useNakijken(periode: NakijkPeriode) {
  return useQuery({
    queryKey: SLEUTELS.nakijken(periode),
    queryFn: () => haalNakijken(periode),
    placeholderData: keepPreviousData,
    refetchInterval: herstelInterval,
  });
}

export function useTerugkerend() {
  return useQuery({ queryKey: SLEUTELS.terugkerend, queryFn: haalTerugkerend, refetchInterval: herstelInterval });
}

/** De laatste wijzigingen die via de app zijn gedaan, met hun herstelstatus. Alleen ophalen als je ze bekijkt. */
export function useWijzigingen(actief: boolean) {
  return useQuery({ queryKey: SLEUTELS.wijzigingen, queryFn: haalWijzigingen, enabled: actief, staleTime: 0 });
}

/** "Nu verversen": opnieuw lezen uit Actual en daarna alle cijfers opnieuw ophalen. */
export function useVernieuw() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: vernieuwGegevens,
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Je spaar- en aflosdoelen met voortgang en tempo. */
export function useDoelen() {
  return useQuery({ queryKey: SLEUTELS.doelen, queryFn: haalDoelen, refetchInterval: herstelInterval });
}

/** Alle controles op de gegevens, ook wat goed is. */
export function useGezondheid() {
  return useQuery({ queryKey: SLEUTELS.gezondheid, queryFn: haalGezondheid, refetchInterval: herstelInterval });
}

/** Alle regels in Actual, met wat ze raken. */
export function useRegels() {
  return useQuery({ queryKey: SLEUTELS.regels, queryFn: haalRegels });
}

/** De rekeningindeling: welke rekening waar hoort. */
export function useIndeling() {
  return useQuery({ queryKey: SLEUTELS.indeling, queryFn: haalIndeling });
}

/** Het opschoonvoorstel voor de categorieën, met de gevolgen. */
export function useCategorieVoorstel() {
  return useQuery({ queryKey: SLEUTELS.categorieVoorstel, queryFn: haalCategorieVoorstel });
}

/** De komende 30 dagen op de betaalrekeningen (schatting). */
export function useVooruitblik() {
  return useQuery({ queryKey: SLEUTELS.vooruitblik, queryFn: haalVooruitblik, refetchInterval: herstelInterval });
}
