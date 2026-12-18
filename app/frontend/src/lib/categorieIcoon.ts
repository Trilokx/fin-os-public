/**
 * Een icoon bij een categorie, voor transacties zonder herkend logo: een
 * winkelwagen bij Boodschappen, bestek bij Uit eten. Eerst op de naam van de
 * categorie, dan op de groep; wat niet past, houdt de initiaal.
 */
import type { IcoonNaam } from '../components/icons/iconen';

const OP_NAAM: readonly [RegExp, IcoonNaam][] = [
  [/boodschappen/i, 'kar'],
  [/uit eten|eten & drinken|restaurant|horeca/i, 'bestek'],
  [/parkeren/i, 'parkeren'],
  [/\bov\b|vervoer|trein|taxi/i, 'trein'],
  [/brandstof|tanken/i, 'brandstof'],
  [/auto/i, 'car'],
  [/kleding/i, 'shirt'],
  [/winkelen/i, 'bag'],
  [/uitgaan|evenement|concert/i, 'ticket'],
  [/reizen|vakantie/i, 'vliegtuig'],
  [/games?/i, 'gamepad'],
  [/giften|cadeau/i, 'cadeau'],
  [/belasting/i, 'overheid'],
  [/bankkosten/i, 'bon'],
  [/contant/i, 'biljet'],
  [/studie|opleiding/i, 'studie'],
  [/lening|freo|schuld/i, 'lening'],
  [/achteraf/i, 'klok'],
  [/creditcard/i, 'card'],
  [/eigen rekening/i, 'swap'],
  [/verzeker/i, 'schild'],
  [/rente/i, 'procent'],
  [/salaris|loon/i, 'koffer'],
  [/teruggave|terugbetaling/i, 'undo'],
  [/overig inkomen/i, 'incoming'],
  [/personen/i, 'persoon'],
  [/te beoordelen/i, 'vraag'],
  [/buffer|sparen/i, 'spaarpot'],
  [/pensioen/i, 'sprout'],
  [/crypto/i, 'bitcoin'],
  [/beleggen/i, 'stijging'],
  [/cloud|hosting/i, 'cloud'],
  [/streaming/i, 'tv'],
  [/\bai\b|software/i, 'spark'],
  [/zorg/i, 'zorg'],
  [/sport|fitness/i, 'halter'],
  [/verzorging|kapper/i, 'schaar'],
  [/broker|tools & data/i, 'kaarsen'],
  [/prop-?firm/i, 'goal'],
  [/woonlasten|huur|hypotheek/i, 'home'],
  [/internet|telefoon/i, 'telefoon'],
  [/\bpost\b/i, 'post'],
  [/huishouden|inrichting/i, 'meubel'],
  [/energie/i, 'bliksem'],
];

const OP_GROEP: readonly [RegExp, IcoonNaam][] = [
  [/boodschappen|eten/i, 'kar'],
  [/vervoer/i, 'car'],
  [/wonen/i, 'home'],
  [/winkelen/i, 'bag'],
  [/vrije tijd/i, 'ticket'],
  [/gezondheid/i, 'zorg'],
  [/abonnement|digitaal/i, 'tv'],
  [/sparen|vermogen/i, 'spaarpot'],
  [/trading/i, 'kaarsen'],
  [/schulden|aflossing/i, 'lening'],
  [/inkomen/i, 'incoming'],
  [/financieel/i, 'overheid'],
];

export function categorieIcoon(categorie: string | null, groep: string | null): IcoonNaam | null {
  for (const [patroon, icoon] of OP_NAAM) if (categorie && patroon.test(categorie)) return icoon;
  for (const [patroon, icoon] of OP_GROEP) if (groep && patroon.test(groep)) return icoon;
  return null;
}
