import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';

interface Kolom {
  kop: string;
  rechts?: boolean;
}

/**
 * Dezelfde gegevens als een grafiek, als tabel. Elke grafiek heeft er een: wie
 * de grafiek niet kan zien, of exact wil lezen, heeft er iets aan.
 */
export function GrafiekTabel({
  label,
  kolommen,
  rijen,
  className,
}: {
  label: string;
  kolommen: readonly Kolom[];
  rijen: readonly ReactNode[][];
  className?: string;
}) {
  return (
    <div className={cx('overflow-auto', className)}>
      <table className="w-full border-collapse text-small">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {kolommen.map((k) => (
              <th
                key={k.kop}
                scope="col"
                className={cx(
                  'border-b border-line pr-2 pb-2 text-micro font-medium text-ink-3',
                  k.rechts ? 'text-right' : 'text-left',
                )}
              >
                {k.kop}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rijen.map((rij, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: de rijen zijn een vaste lijst zonder eigen sleutel
            <tr key={r}>
              {rij.map((cel, c) => (
                <td
                  // biome-ignore lint/suspicious/noArrayIndexKey: de kolommen liggen vast
                  key={c}
                  className={cx('border-b border-line py-[9px] pr-2', kolommen[c]?.rechts && 'text-right')}
                >
                  {cel}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
