import type { Opties } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import { CategorieKiezer } from '../../components/ui/CategorieKiezer';
import { meervoud } from '../../lib/format';

interface Props {
  aantal: number;
  categorieen: Opties['categorieen'];
  onKies: (categorie: string | null) => void;
  onWis: () => void;
}

/**
 * Onderaan het scherm zodra je transacties selecteert: één categorie voor allemaal.
 * Alleen met een muis en toetsenbord; op een telefoon is er geen selectie.
 */
export function BulkBalk({ aantal, categorieen, onKies, onWis }: Props) {
  return (
    <section
      aria-label="Selectie"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4 telefoon:hidden"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-surface shadow-pop">
        <span role="status" className="text-[13.5px] font-medium">
          {meervoud(aantal, 'transactie', 'transacties')} geselecteerd
        </span>
        <CategorieKiezer categorieen={categorieen} gekozen={null} metWeghalen={false} zijde="top" onKies={onKies}>
          <button
            type="button"
            data-bulk-categorie
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-surface px-3.5 text-[13.5px] font-[580] text-ink hover:opacity-90"
          >
            <Icon naam="tag" maat={15} />
            Categorie kiezen
          </button>
        </CategorieKiezer>
        <button
          type="button"
          onClick={onWis}
          className="h-9 rounded-xl px-2.5 text-[13.5px] font-medium text-surface/80 underline-offset-2 hover:text-surface hover:underline"
        >
          Wis selectie
        </button>
      </div>
    </section>
  );
}
