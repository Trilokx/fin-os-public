import type { Opties, Transactie } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import { CategorieKiezer } from '../../components/ui/CategorieKiezer';
import { CategoriePil } from './TransactieRegel';

interface Props {
  t: Transactie;
  categorieen: Opties['categorieen'];
  onKies: (t: Transactie, categorie: string | null) => void;
}

/**
 * De categoriepil van een transactie als knop: klik (of druk op c) en kies een
 * andere. Alleen voor transacties die een categorie kunnen krijgen.
 */
export function CategorieKnop({ t, categorieen, onKies }: Props) {
  return (
    <CategorieKiezer
      categorieen={categorieen}
      gekozen={t.categorieId}
      bedrag={t.bedrag}
      metWeghalen
      onKies={(c) => onKies(t, c)}
    >
      <button
        type="button"
        data-categorie
        aria-label={`Categorie van ${t.naam}: ${t.categorie ?? 'geen'}. Kies een andere`}
        className="group/knop inline-flex max-w-full items-center gap-1 rounded-full outline-offset-2"
      >
        <CategoriePil t={t} />
        <Icon
          naam="down"
          maat={13}
          className="-ml-0.5 flex-none text-ink-3 opacity-0 transition-opacity group-hover/knop:opacity-100 group-focus-visible/knop:opacity-100 telefoon:opacity-100"
        />
      </button>
    </CategorieKiezer>
  );
}
