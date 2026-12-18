import type { BudgetLaag } from '@finos/shared';

export const LAAG_NAAM: Record<BudgetLaag, string> = {
  vast: 'Vaste lasten',
  'niet-maandelijks': 'Niet elke maand',
  flexibel: 'Flexibel',
  zakelijk: 'Zakelijk',
  sparen: 'Sparen',
};

export const LAAG_UITLEG: Record<BudgetLaag, string> = {
  vast: 'Elke maand ongeveer hetzelfde: huur, verzekering, abonnementen, aflossing.',
  'niet-maandelijks': 'Komt niet elke maand, maar wel elk jaar: het bedrag is een twaalfde van een jaar.',
  flexibel: 'Wat je elke maand zelf stuurt: boodschappen, uit eten, vervoer.',
  zakelijk: 'Trading en andere zakelijke kosten, apart van het huishouden.',
  sparen: 'Wat je opzij zet: sparen, beleggen, pensioen.',
};
