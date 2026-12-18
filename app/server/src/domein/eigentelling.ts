/**
 * Wat de app zelf uit de boekingen kan afleiden gaat vóór wat de keten in een
 * statusbestand schreef: de kaartdekking (laatste geïmporteerde kaartregel) en
 * de PayPal-betalingen zonder winkel (koppeling met de PayPal-rekening).
 */
import type { Omgeving } from '../omgeving';
import type { Boek } from './boek';
import { kaartIngelezenTot } from './kaartcsv';

export function metEigenTellingen(boek: Boek, omgeving: Omgeving): Omgeving {
  const kaart = kaartIngelezenTot(boek.snapshot.tx, boek.rekeningVanNaam(boek.indeling.kaart)?.id);
  const pp = boek.payPalKoppeling();
  return {
    ...omgeving,
    ...(kaart ? { creditcardTot: kaart } : {}),
    ...(pp.vanaf ? { payPalZonderWinkel: { aantal: pp.zonder, totaal: pp.zonderTotaal } } : {}),
  };
}
