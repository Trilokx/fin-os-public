/** Alle cijfers voor het scherm Rekeningen en voor de pagina van één rekening. */
import type {
  IsoDatum,
  RekeningDetail,
  Rekening as RekeningDto,
  Rekeningen,
  RekeningGroep,
  RekeningGroepSleutel,
} from '@finos/shared';
import type { Omgeving } from '../omgeving';
import { bankControle, bankStatus } from './bankcontrole';
import type { Boek } from './boek';
import { dagenTussen, dagenVerschil, plusDagen } from './datum';
import { geldOpRekeningen } from './geld';
import { rekeningBeheer } from './rekeningbeheer';
import { bepaalVermogen, GROEPSNAAM, type Rekening } from './rekeningen';
import { bouwVerloop, vermogensVerloop } from './verloop';

/** Zoveel dagen saldo in het lijntje bij elke rekening. */
const LIJN_DAGEN = 60;
/** Minder geschiedenis dan dit is geen lijntje waard. */
const LIJN_MIN_DAGEN = 7;

const GROEP_VOLGORDE: readonly RekeningGroepSleutel[] = ['betalen', 'sparen', 'beleggen', 'schulden', 'overig'];

/** Saldo per dag over de laatste dagen, eindigend vandaag; `null` bij te weinig geschiedenis. */
function lijnVan(boek: Boek, id: string): number[] | null {
  const tx = boek.transactiesVan(id);
  let eerste: IsoDatum | null = null;
  for (const t of tx) if (eerste === null || t.date < eerste) eerste = t.date;
  if (eerste === null || dagenVerschil(eerste, boek.vandaag) + 1 < LIJN_MIN_DAGEN) return null;

  const start = plusDagen(boek.vandaag, -(LIJN_DAGEN - 1));
  const perDag = new Map<IsoDatum, number>();
  let lopend = 0;
  for (const t of tx) {
    if (t.date < start) lopend += t.amount;
    else perDag.set(t.date, (perDag.get(t.date) ?? 0) + t.amount);
  }
  const reeks: number[] = [];
  for (const d of dagenTussen(eerste > start ? eerste : start, boek.vandaag)) {
    lopend += perDag.get(d) ?? 0;
    reeks.push(lopend);
  }
  return reeks;
}

function maakRekening(boek: Boek, r: Rekening): RekeningDto {
  const account = boek.rekening(r.id);
  const echt = boek.transactiesVan(r.id).filter((t) => !t.starting_balance_flag && !boek.isAfgeleid(t));
  let laatste: IsoDatum | null = null;
  for (const t of echt) if (laatste === null || t.date > laatste) laatste = t.date;
  return {
    id: r.id,
    naam: r.naam,
    groep: r.groep,
    saldo: r.saldo,
    buitenBudget: Boolean(account?.offbudget),
    beheer: account ? rekeningBeheer(boek, account) : { naam: false, stand: false, sluiten: false },
    laatsteBoeking: laatste,
    aantalBoekingen: echt.length,
    bank: account ? bankStatus(boek, account) : null,
    lijn: lijnVan(boek, r.id),
    afgeleid: boek.afgeleidVan(r.id),
  };
}

const meta = (boek: Boek, omgeving: Omgeving, geladen: Date): Rekeningen['meta'] => ({
  vandaag: boek.vandaag,
  geladen: geladen.toISOString(),
  sync: omgeving.laatsteSync?.toISOString() ?? null,
});

/**
 * Wat niet in het nettovermogen zit: bewust buiten gehouden posten, verborgen
 * rekeningen, gesloten rekeningen met een saldo, en bevestigde posten uit de
 * vermogenslijst waar geen rekening in Actual bij is.
 */
export function nietMeegeteld(boek: Boek, omgeving: Omgeving): Rekeningen['nietMee'] {
  const lijst: Rekeningen['nietMee'] = omgeving.vermogenBuiten.map((b) => ({
    naam: b.naam,
    bedrag: b.waarde,
    reden: b.notitie,
    letOp: false,
  }));
  for (const a of boek.rekeningen) {
    if (a.closed) {
      const saldo = boek.saldo(a.id);
      if (saldo !== 0)
        lijst.push({
          naam: a.name,
          bedrag: saldo,
          reden: 'Gesloten rekening met een saldo: telt niet mee. Klopt dat saldo nog?',
          letOp: true,
        });
    } else if (boek.indeling.verborgen.has(a.name)) {
      lijst.push({
        naam: a.name,
        bedrag: boek.saldo(a.id),
        reden: 'Alleen bron voor winkelnamen; telt niet mee in je nettovermogen.',
        letOp: false,
      });
    }
  }
  for (const p of omgeving.vermogenBevestigd) {
    const rekening = boek.rekeningVanNaam(p.naam);
    if (rekening && !rekening.closed) continue;
    const bedrag = p.soort === 'schuld' ? -Math.abs(p.waarde) : p.waarde;
    lijst.push({
      naam: p.naam,
      bedrag,
      reden:
        bedrag === 0
          ? 'Staat in je vermogenslijst op nul, zonder rekening in Actual. Zodra er iets op staat: maak een rekening aan.'
          : 'Staat in je vermogenslijst, maar er is geen rekening met deze naam in Actual: dit ontbreekt in je nettovermogen.',
      letOp: bedrag !== 0,
    });
  }
  return lijst;
}

export function bouwRekeningen(boek: Boek, omgeving: Omgeving, geladen: Date): Rekeningen {
  const vermogen = bepaalVermogen(boek);
  const groepen: RekeningGroep[] = [];
  for (const sleutel of GROEP_VOLGORDE) {
    const leden = vermogen.rekeningen.filter((r) => r.groep === sleutel);
    if (leden.length === 0) continue;
    groepen.push({
      sleutel,
      naam: GROEPSNAAM[sleutel],
      totaal: leden.reduce((som, r) => som + r.saldo, 0),
      rekeningen: leden.map((r) => maakRekening(boek, r)),
    });
  }
  const netto = vermogensVerloop(boek, new Set(vermogen.rekeningen.map((r) => r.id)));
  const controle = bankControle(boek);
  return {
    meta: meta(boek, omgeving, geladen),
    netto: vermogen.netto,
    bezit: vermogen.bezit,
    schuld: vermogen.schuld,
    groepen,
    verloop: { netto: netto.verloop, nettoVanaf: netto.vanaf, geld: geldOpRekeningen(boek) },
    bankControle: {
      gecontroleerd: controle.klopt.length + controle.wijktAf.length,
      klopt: controle.klopt.length,
      wijktAf: controle.wijktAf.length,
    },
    nietMee: nietMeegeteld(boek, omgeving),
  };
}

/** De pagina van één (getoonde) rekening; `null` als die niet bestaat of niet getoond wordt. */
export function bouwRekeningDetail(boek: Boek, omgeving: Omgeving, geladen: Date, id: string): RekeningDetail | null {
  const r = bepaalVermogen(boek).rekeningen.find((x) => x.id === id);
  if (!r) return null;
  const mutaties = new Map<IsoDatum, number>();
  for (const t of boek.transactiesVan(id)) mutaties.set(t.date, (mutaties.get(t.date) ?? 0) + t.amount);
  return {
    meta: meta(boek, omgeving, geladen),
    rekening: maakRekening(boek, r),
    verloop: bouwVerloop(mutaties, boek.vandaag),
  };
}
