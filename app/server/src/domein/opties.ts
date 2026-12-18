/** De keuzes voor de filters en de categoriekiezer van het scherm Transacties. */
import type { Opties } from '@finos/shared';
import type { Boek } from './boek';
import { bepaalVermogen } from './rekeningen';

export function bouwOpties(boek: Boek): Opties {
  const groepen = new Map(bepaalVermogen(boek).rekeningen.map((r) => [r.id, r.groep]));
  return {
    vandaag: boek.vandaag,
    rekeningen: boek.rekeningen
      .filter((a) => !boek.indeling.verborgen.has(a.name))
      .map((a) => ({
        id: a.id,
        naam: a.name,
        groep: groepen.get(a.id) ?? 'overig',
        gesloten: a.closed,
        buitenBudget: a.offbudget,
      })),
    categorieen: boek.snapshot.categories.map((c) => ({
      id: c.id,
      naam: c.name,
      groepId: c.group_id,
      groep: boek.groepVan(c),
      inkomen: c.is_income,
      verborgen: c.hidden,
      telt: c.is_income ? 'in' : boek.indeling.vermogensGroepen.has(boek.groepVan(c)) ? 'intern' : 'uit',
    })),
  };
}
