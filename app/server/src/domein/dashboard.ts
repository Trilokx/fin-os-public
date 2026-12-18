/** Alle cijfers voor het Dashboard, uit één grootboek en één omgeving. */
import type { Dashboard } from '@finos/shared';
import type { Omgeving } from '../omgeving';
import { bepaalAandacht } from './aandacht';
import { bankControle } from './bankcontrole';
import type { Boek } from './boek';
import { categorieVergelijking } from './categorieen';
import { maandVan, plusMaanden } from './datum';
import { metEigenTellingen } from './eigentelling';
import { geldOpRekeningen } from './geld';
import { analyseer, dezeMaand, kasstroom } from './maanden';
import { moetNakijken } from './nakijken';
import { bepaalVermogen, vermogenDelen } from './rekeningen';
import { maakRij } from './transacties';

export interface DashboardOpties {
  versie: string;
  geladen: Date;
  /** Foutmelding van de laatste poging om te verversen, of `null`. */
  ladenFout: string | null;
}

/** Zoveel transacties zonder categorie laat het Dashboard zien. */
const RECENT = 5;

export function bouwDashboard(boek: Boek, omgeving: Omgeving, opties: DashboardOpties): Dashboard {
  const vermogen = bepaalVermogen(boek);
  const analyse = analyseer(boek);
  const maand = maandVan(boek.vandaag);
  const sinds = `${plusMaanden(maand, -2)}-01`;
  const zonderCategorie = boek.tx
    .filter((t) => t.date >= sinds && moetNakijken(boek, t))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.sort_order ?? 0) - (a.sort_order ?? 0));

  return {
    meta: {
      vandaag: boek.vandaag,
      maand,
      naam: omgeving.naam,
      geladen: opties.geladen.toISOString(),
      versie: opties.versie,
      sync: omgeving.laatsteSync?.toISOString() ?? null,
    },
    geldOpRekeningen: geldOpRekeningen(boek),
    vermogen: {
      bezit: vermogen.bezit,
      schuld: vermogen.schuld,
      netto: vermogen.netto,
      ...vermogenDelen(vermogen),
      buiten: omgeving.vermogenBuiten,
    },
    dezeMaand: dezeMaand(boek, analyse),
    kasstroom: kasstroom(boek, analyse),
    categorieen: categorieVergelijking(boek, analyse),
    teBeoordelen: {
      aantal: zonderCategorie.length,
      recent: zonderCategorie.slice(0, RECENT).map((t) => maakRij(boek, t)),
    },
    aandacht: bepaalAandacht({
      vandaag: boek.vandaag,
      omgeving: metEigenTellingen(boek, omgeving),
      zonderCategorie: zonderCategorie.length,
      nietIngedeeld: vermogen.nietIngedeeld,
      bank: bankControle(boek),
      ladenFout: opties.ladenFout,
    }),
  };
}
