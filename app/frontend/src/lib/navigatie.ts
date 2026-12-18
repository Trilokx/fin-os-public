import type { IcoonNaam } from '../components/icons/iconen';

export type Pad =
  | '/'
  | '/rekeningen'
  | '/transacties'
  | '/nakijken'
  | '/inzicht'
  | '/kasstroom'
  | '/kalender'
  | '/budget'
  | '/terugkerend'
  | '/doelen'
  | '/rapporten'
  | '/instellingen';

export interface NavItem {
  to: Pad;
  label: string;
  icoon: IcoonNaam;
  groep: 'overzicht' | 'plannen' | 'beheer';
  /** Staat in de onderbalk op een telefoon; de rest zit achter "Meer". */
  mobiel: boolean;
  /** Wat dit scherm doet, in één zin (voor de zoekbalk). */
  beschrijving: string;
}

/** Het hoofdmenu, in vaste volgorde. Eén plek: zijbalk, onderbalk en zoekbalk lezen dit. */
export const NAVIGATIE: readonly NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icoon: 'dash',
    groep: 'overzicht',
    mobiel: true,
    beschrijving: 'Hoe sta je ervoor?',
  },
  {
    to: '/rekeningen',
    label: 'Rekeningen',
    icoon: 'bank',
    groep: 'overzicht',
    mobiel: true,
    beschrijving:
      'Al je rekeningen en spaarpotten, met het verloop van je nettovermogen. Toevoegen, bijwerken en sluiten kan hier ook.',
  },
  {
    to: '/transacties',
    label: 'Transacties',
    icoon: 'swap',
    groep: 'overzicht',
    mobiel: true,
    beschrijving: 'Elke transactie als dagboek: zoeken, filteren, indelen en regels maken.',
  },
  {
    to: '/nakijken',
    label: 'Nakijken',
    icoon: 'inbox',
    groep: 'overzicht',
    mobiel: false,
    beschrijving: 'Transacties die nog een categorie nodig hebben, met een voorstel uit je eigen geschiedenis.',
  },
  {
    to: '/kasstroom',
    label: 'Kasstroom',
    icoon: 'flow',
    groep: 'overzicht',
    mobiel: false,
    beschrijving: 'Wat er per maand binnenkomt en uitgaat, en waar het heen gaat.',
  },
  {
    to: '/kalender',
    label: 'Kalender',
    icoon: 'cal',
    groep: 'overzicht',
    mobiel: false,
    beschrijving: 'Per dag wat er binnenkwam en uitging, en waar je saldo de komende weken naartoe gaat.',
  },
  {
    to: '/inzicht',
    label: 'Inzicht',
    icoon: 'spark',
    groep: 'plannen',
    mobiel: false,
    beschrijving:
      'Waar je geld heen gaat, wat stijgt en wat onbekend is: de laatste twaalf maanden naast het jaar ervoor.',
  },
  {
    to: '/budget',
    label: 'Budget',
    icoon: 'wallet',
    groep: 'plannen',
    mobiel: true,
    beschrijving: 'Je plan per maand, met één tot vijf maanden naast elkaar.',
  },
  {
    to: '/terugkerend',
    label: 'Terugkerend',
    icoon: 'repeat',
    groep: 'plannen',
    mobiel: false,
    beschrijving: 'Vaste lasten en abonnementen, herkend uit je transacties.',
  },
  {
    to: '/doelen',
    label: 'Doelen',
    icoon: 'goal',
    groep: 'plannen',
    mobiel: false,
    beschrijving: 'Spaardoelen en aflosdoelen, met het tempo dat je nodig hebt.',
  },
  {
    to: '/rapporten',
    label: 'Rapporten',
    icoon: 'bars',
    groep: 'plannen',
    mobiel: false,
    beschrijving: 'Uitgaven, inkomsten, kasstroom en vermogen, met eigen filters en weergaven.',
  },
  {
    to: '/instellingen',
    label: 'Instellingen',
    icoon: 'sliders',
    groep: 'beheer',
    mobiel: false,
    beschrijving: 'Rekeningen, bankkoppelingen, categorieën, regels en uiterlijk.',
  },
];
