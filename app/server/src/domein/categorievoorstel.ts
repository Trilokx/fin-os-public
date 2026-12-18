/**
 * Het categorievoorstel uit docs/ontwerp/categorieen-voorstel.json (alleen wat de omzetting
 * nodig heeft). Een test bewaakt dat het gelijk blijft aan dat bestand; pas het daar aan.
 */
import type { Voorstel } from './categorieomzetting';

export const CATEGORIEVOORSTEL: Voorstel = {
  groepen: [
    {
      naam: 'Inkomen',
      telt_als: 'inkomen',
      categorieen: [
        {
          naam: 'Salaris',
          van: ['Inkomsten/Salaris'],
        },
        {
          naam: 'Overig inkomen',
          van: ['Inkomsten/Overig inkomen', 'Inkomsten/Prive-ontvangst'],
        },
        {
          naam: 'Teruggaven',
          van: ['Inkomsten/Teruggaaf'],
        },
        {
          naam: 'Rente',
          van: ['Inkomsten/Spaarrente'],
        },
        {
          naam: 'Beginsaldo',
          van: ['Inkomsten/Starting Balances'],
          systeem: true,
        },
      ],
    },
    {
      naam: 'Wonen',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Woonlasten',
          van: ['Noodzakelijke uitgaven/Wonen'],
        },
        {
          naam: 'Internet & telefoon',
          van: ['Noodzakelijke uitgaven/Telecom'],
        },
        {
          naam: 'Huishouden & inrichting',
          van: [
            'Noodzakelijke uitgaven/Huishouden',
            'Noodzakelijke uitgaven/Inrichting',
            'Noodzakelijke uitgaven/Overig wonen',
          ],
        },
        {
          naam: 'Post',
          van: ['Noodzakelijke uitgaven/Post'],
        },
      ],
    },
    {
      naam: 'Boodschappen & eten',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Boodschappen',
          van: [
            'Noodzakelijke uitgaven/Supermarkt',
            'Noodzakelijke uitgaven/Bakker',
            'Noodzakelijke uitgaven/Verswinkel',
          ],
        },
        {
          naam: 'Uit eten & drinken',
          van: [
            'Vrije besteding/Restaurant',
            'Vrije besteding/Cafe',
            'Vrije besteding/Overig uitgaan',
            'Noodzakelijke uitgaven/Gemaksmaaltijd',
            'Noodzakelijke uitgaven/Snacks',
          ],
        },
      ],
    },
    {
      naam: 'Vervoer',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Brandstof',
          van: ['Noodzakelijke uitgaven/Brandstof', 'Noodzakelijke uitgaven/Overig tankstation'],
        },
        {
          naam: 'Parkeren',
          van: ['Noodzakelijke uitgaven/Parkeren'],
        },
        {
          naam: 'OV & overig vervoer',
          van: [
            'Noodzakelijke uitgaven/Openbaar vervoer',
            'Noodzakelijke uitgaven/Overig vervoer',
            'Noodzakelijke uitgaven/Autowas',
          ],
        },
      ],
    },
    {
      naam: 'Gezondheid & verzorging',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Zorgverzekering & zorg',
          van: ['Noodzakelijke uitgaven/Verzekering', 'Noodzakelijke uitgaven/Zorg'],
        },
        {
          naam: 'Verzorging',
          van: ['Noodzakelijke uitgaven/Drogist', 'Noodzakelijke uitgaven/Kapper', 'Noodzakelijke uitgaven/Verzorging'],
        },
        {
          naam: 'Sport & fitness',
          van: ['Noodzakelijke uitgaven/Sport', 'Vrije besteding/Sportkleding'],
        },
      ],
    },
    {
      naam: 'Abonnementen & digitaal',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'AI & software',
          van: ['Vrije besteding/AI-abonnement', 'Vrije besteding/Software'],
        },
        {
          naam: 'Cloud & hosting',
          van: ['Vrije besteding/Cloud', 'Vrije besteding/Hosting', 'Vrije besteding/Datadienst'],
        },
        {
          naam: 'Streaming & apps',
          van: ['Vrije besteding/Apple diensten', 'Noodzakelijke uitgaven/Abonnement'],
        },
      ],
    },
    {
      naam: 'Winkelen',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Kleding',
          van: ['Vrije besteding/Kleding'],
        },
        {
          naam: 'Overig winkelen',
          van: ['Vrije besteding/Overig winkelen', 'Vrije besteding/Sieraden', 'Schuld/Winkel'],
        },
      ],
    },
    {
      naam: 'Vrije tijd',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Games',
          van: ['Vrije besteding/Games'],
        },
        {
          naam: 'Uitgaan & evenementen',
          van: ['Vrije besteding/Bioscoop', 'Vrije besteding/Evenement'],
        },
        {
          naam: 'Reizen',
          van: ['Vermogensopbouw/Reizen'],
        },
      ],
    },
    {
      naam: 'Financieel',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Bankkosten',
          van: ['Noodzakelijke uitgaven/Bank'],
        },
        {
          naam: 'Belastingen',
          van: ['Noodzakelijke uitgaven/Belasting'],
        },
        {
          naam: 'Giften',
          van: ['Noodzakelijke uitgaven/Donatie'],
        },
        {
          naam: 'Contant geld',
          van: ['Noodzakelijke uitgaven/Geldautomaat'],
        },
      ],
    },
    {
      naam: 'Schulden & aflossingen',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Freo & leningen',
          van: ['Schuld/Lening'],
        },
        {
          naam: 'Studieschuld',
          van: ['Schuld/Studieschuld'],
        },
        {
          naam: 'Achteraf betalen',
          van: ['Schuld/Achteraf betalen'],
        },
      ],
    },
    {
      naam: 'Sparen & vermogen',
      telt_als: 'vermogen',
      categorieen: [
        {
          naam: 'Sparen',
          van: ['Vermogensopbouw/Sparen'],
        },
        {
          naam: 'Buffer',
          van: ['Vermogensopbouw/Noodbuffer'],
        },
        {
          naam: 'Pensioen',
          van: ['Vermogensopbouw/Pensioen'],
        },
        {
          naam: 'Beleggen',
          van: ['Vermogensopbouw/Beleggen'],
        },
        {
          naam: 'Crypto',
          van: ['Vermogensopbouw/Crypto'],
        },
      ],
    },
    {
      naam: 'Trading',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Prop-firm kosten',
          van: ['Trading & risico/Prop fee'],
        },
        {
          naam: 'Tools & data',
          van: ['Trading & risico/Trading tool', 'Trading & risico/Marktdata'],
        },
        {
          naam: 'Broker',
          van: ['Trading & risico/Broker'],
        },
      ],
    },
    {
      naam: 'Interne geldstromen',
      telt_als: 'intern',
      categorieen: [
        {
          naam: 'Creditcardaflossing',
          van: ['Schuld/Aflossing'],
        },
        {
          naam: 'Eigen rekening',
          van: ['Schuld/Eigen rekening', 'Vermogensopbouw/Eigen rekening'],
        },
      ],
    },
    {
      naam: 'Overig & te beoordelen',
      telt_als: 'uitgave',
      categorieen: [
        {
          naam: 'Personen',
          van: ['Schuld/Prive-overboeking'],
        },
        {
          naam: 'Terugbetalingen',
          van: ['Schuld/Terugbetaling'],
        },
        {
          naam: 'Te beoordelen',
          van: ['Schuld/Onbekend', 'Schuld/PayPal', 'Schuld/Transactiereferentie', 'Schuld/Zakelijke betaling'],
        },
      ],
    },
  ],
};
