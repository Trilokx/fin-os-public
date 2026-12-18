/**
 * Transacties indelen vanuit de schermen: één of meer tegelijk, een regel
 * maken, en alles ongedaan maken.
 *
 * Wat je kiest is meteen te zien (de rij past zich aan zodra je klikt) en
 * wordt daarna door de server bevestigd; gaat er iets mis, dan zie je precies
 * de oude stand terug en leest de melding wat er misging. Na een geslaagde
 * wijziging staat er onderaan een melding met "Ongedaan maken".
 */
import type {
  CategoriseerInvoer,
  Dashboard,
  Opties,
  RegelMakenInvoer,
  Transactie,
  TransactieLijst,
} from '@finos/shared';
import { type InfiniteData, type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { toon } from '../components/ui/Toast';
import { categoriseer, draaiTerug, maakRegel, zetEenmalig, zetMeetellen } from './api';
import { meervoud } from './format';
import { SLEUTELS, useOpties } from './queries';

type OptieCategorie = Opties['categorieen'][number];

/** De rij zoals ze er na het indelen uitziet: wat de server zal bevestigen. */
export function metCategorie(t: Transactie, categorie: OptieCategorie | null): Transactie {
  return {
    ...t,
    categorieId: categorie?.id ?? null,
    categorie: categorie?.naam ?? null,
    groep: categorie?.groep ?? null,
    soort: categorie ? categorie.telt : 'geen',
  };
}

const isLijst = (data: unknown): data is TransactieLijst =>
  typeof data === 'object' && data !== null && 'rijen' in data && Array.isArray((data as TransactieLijst).rijen);
const isPaginas = (data: unknown): data is InfiniteData<TransactieLijst> =>
  typeof data === 'object' && data !== null && 'pages' in data && Array.isArray((data as InfiniteData<unknown>).pages);

/** Past overal waar transacties in de cache staan de gekozen categorie toe. */
function pasCacheToe(client: QueryClient, ids: ReadonlySet<string>, categorie: OptieCategorie | null): void {
  const pas = (rij: Transactie) => (ids.has(rij.id) && rij.indeelbaar ? metCategorie(rij, categorie) : rij);
  client.setQueriesData({ queryKey: ['transacties'] }, (data: unknown) => {
    if (isPaginas(data)) return { ...data, pages: data.pages.map((p) => ({ ...p, rijen: p.rijen.map(pas) })) };
    if (isLijst(data)) return { ...data, rijen: data.rijen.map(pas) };
    return data;
  });
  client.setQueriesData({ queryKey: ['transactie'] }, (data: unknown) =>
    typeof data === 'object' && data !== null && 'id' in data ? pas(data as Transactie) : data,
  );
  // Op het Dashboard verdwijnt een transactie uit "te beoordelen" zodra ze een categorie heeft.
  if (categorie) {
    client.setQueryData<Dashboard>(SLEUTELS.dashboard, (d) => {
      if (!d) return d;
      const over = d.teBeoordelen.recent.filter((t) => !ids.has(t.id));
      const weg = d.teBeoordelen.recent.length - over.length;
      return { ...d, teBeoordelen: { aantal: Math.max(0, d.teBeoordelen.aantal - weg), recent: over } };
    });
  }
}

/** Alles wat van de wijziging afhangt opnieuw ophalen. */
const vernieuwAlles = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: ['transacties'] }),
    client.invalidateQueries({ queryKey: ['transactie'] }),
    client.invalidateQueries({ queryKey: SLEUTELS.dashboard }),
    client.invalidateQueries({ queryKey: SLEUTELS.wijzigingen }),
    client.invalidateQueries({ queryKey: ['nakijken'] }),
    client.invalidateQueries({ queryKey: SLEUTELS.inzicht }),
    client.invalidateQueries({ queryKey: ['kalender'] }),
  ]);

export function useCategoriseer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (invoer: CategoriseerInvoer) => categoriseer(invoer),
    onMutate: async (invoer) => {
      await client.cancelQueries({ queryKey: ['transacties'] });
      const opties = client.getQueryData<Opties>(SLEUTELS.opties);
      const categorie = invoer.categorie ? (opties?.categorieen.find((c) => c.id === invoer.categorie) ?? null) : null;
      const vorige = {
        lijsten: client.getQueriesData({ queryKey: ['transacties'] }),
        enkel: client.getQueriesData({ queryKey: ['transactie'] }),
        dashboard: client.getQueryData<Dashboard>(SLEUTELS.dashboard),
      };
      // Zonder de opties weten we niet wat de categorie voor de cijfers betekent: dan wachten we op de server.
      if (invoer.categorie === null || categorie) pasCacheToe(client, new Set(invoer.ids), categorie);
      return vorige;
    },
    onError: (_fout, _invoer, vorige) => {
      if (!vorige) return;
      for (const [sleutel, data] of [...vorige.lijsten, ...vorige.enkel]) client.setQueryData(sleutel, data);
      client.setQueryData(SLEUTELS.dashboard, vorige.dashboard);
    },
    onSettled: () => vernieuwAlles(client),
  });
}

export function useTerugdraaien() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (groep: string) => draaiTerug(groep),
    onSuccess: (u) => {
      toon(
        u.overgeslagen > 0
          ? `Teruggedraaid. ${meervoud(u.overgeslagen, 'wijziging bleef', 'wijzigingen bleven')} staan omdat je ${
              u.overgeslagen === 1 ? 'die' : 'ze'
            } intussen zelf hebt aangepast.`
          : u.regelVerwijderd
            ? 'Teruggedraaid, inclusief de regel.'
            : 'Teruggedraaid.',
      );
    },
    onError: (fout) => toon(`Terugdraaien mislukt. ${fout.message}`),
    // Terugdraaien kan ook rekeningen raken (toevoegen, stand, sluiten): dan klopt alles pas na een volledige verversing.
    onSettled: () => client.invalidateQueries(),
  });
}

/** Een categorie op transacties zetten, met een melding en een knop om het ongedaan te maken. */
export function useIndelen() {
  const { mutate } = useCategoriseer();
  const terug = useTerugdraaien();
  const opties = useOpties();
  const categorieen = opties.data?.categorieen;
  const { mutate: draai } = terug;

  return useCallback(
    (ids: readonly string[], categorieId: string | null, opties?: { naSucces?: () => void }) => {
      const naam = categorieId
        ? (categorieen?.find((c) => c.id === categorieId)?.naam ?? 'de gekozen categorie')
        : null;
      mutate(
        { ids: [...ids], categorie: categorieId },
        {
          onSuccess: (u) => {
            opties?.naSucces?.();
            if (!u.groep) {
              toon(u.ongewijzigd > 0 ? 'Dit was al zo ingedeeld.' : 'Er viel niets te wijzigen.');
              return;
            }
            const groep = u.groep;
            toon(
              naam
                ? `${meervoud(u.aantal, 'transactie', 'transacties')} ingedeeld als ${naam}`
                : `Categorie weggehaald bij ${meervoud(u.aantal, 'transactie', 'transacties')}`,
              { actie: { label: 'Ongedaan maken', onClick: () => draai(groep) } },
            );
          },
          onError: (fout) => toon(`Indelen mislukt. ${fout.message}`),
        },
      );
    },
    [mutate, draai, categorieen],
  );
}

/** Een regel maken (en eventueel bestaande transacties indelen), met een knop om alles ongedaan te maken. */
export function useMaakRegel() {
  const client = useQueryClient();
  const { mutate: draai } = useTerugdraaien();
  return useMutation({
    mutationFn: (invoer: RegelMakenInvoer) => maakRegel(invoer),
    onSuccess: (u, invoer) => {
      const tekst =
        u.regelId === null
          ? `Er was al een regel voor "${invoer.tekst}"; ${meervoud(u.ingedeeld, 'transactie', 'transacties')} ingedeeld`
          : u.ingedeeld > 0
            ? `Regel gemaakt; ${meervoud(u.ingedeeld, 'bestaande transactie', 'bestaande transacties')} ingedeeld`
            : 'Regel gemaakt voor nieuwe transacties';
      const groep = u.groep;
      toon(tekst, groep ? { actie: { label: 'Ongedaan maken', onClick: () => draai(groep) } } : {});
    },
    onError: (fout) => toon(`Regel maken mislukt. ${fout.message}`),
    onSettled: () => vernieuwAlles(client),
  });
}

/**
 * Transacties als eenmalig markeren (of dat weghalen). Ze blijven meetellen in
 * wat je uitgaf, niet in gemiddelden. Daarna gaat alles opnieuw: gemiddelden
 * op Dashboard en Kasstroom veranderen mee.
 */
export function useEenmalig() {
  const client = useQueryClient();
  const { mutate: draai } = useTerugdraaien();
  return useMutation({
    mutationFn: (invoer: { ids: string[]; eenmalig: boolean }) => zetEenmalig(invoer),
    onSuccess: (u, invoer) => {
      if (!u.groep) {
        toon(invoer.eenmalig ? 'Dit was al als eenmalig gemarkeerd.' : 'Dit telde al mee.');
        return;
      }
      const groep = u.groep;
      toon(
        invoer.eenmalig
          ? `${meervoud(u.aantal, 'transactie telt', 'transacties tellen')} niet mee in gemiddelden`
          : `${meervoud(u.aantal, 'transactie telt', 'transacties tellen')} weer mee in gemiddelden`,
        { actie: { label: 'Ongedaan maken', onClick: () => draai(groep) } },
      );
    },
    onError: (fout) => toon(`Opslaan mislukt. ${fout.message}`),
    onSettled: () => client.invalidateQueries(),
  });
}

/** Transacties buiten inkomen en uitgaven houden, of weer laten meetellen; met ongedaan maken. */
export function useMeetellen() {
  const client = useQueryClient();
  const { mutate: draai } = useTerugdraaien();
  return useMutation({
    mutationFn: (invoer: { ids: string[]; meetellen: boolean }) => zetMeetellen(invoer),
    onSuccess: (u, invoer) => {
      if (!u.groep) {
        toon(invoer.meetellen ? 'Dit telde al mee.' : 'Dit telde al niet mee.');
        return;
      }
      const groep = u.groep;
      toon(
        invoer.meetellen
          ? `${meervoud(u.aantal, 'transactie telt', 'transacties tellen')} weer mee in inkomsten en uitgaven`
          : `${meervoud(u.aantal, 'transactie telt', 'transacties tellen')} niet mee in inkomsten en uitgaven`,
        { actie: { label: 'Ongedaan maken', onClick: () => draai(groep) } },
      );
    },
    onError: (fout) => toon(`Opslaan mislukt. ${fout.message}`),
    onSettled: () => client.invalidateQueries(),
  });
}
