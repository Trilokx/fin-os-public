import type { Opties, RapportGroepeer, RapportPer, RapportPeriode, RapportSoort } from '@finos/shared';
import { Icon } from '../../components/icons/Icon';
import { FilterChip } from '../../components/ui/FilterChip';
import { MeerkeuzeLijst, PANEELKNOP } from '../../components/ui/MeerkeuzeLijst';
import { Segmented } from '../../components/ui/Segmented';
import { cx } from '../../lib/cx';
import { korteDatum, meervoud } from '../../lib/format';
import type { RapportZoek } from './zoek';

export const SOORT_LABEL: Record<RapportSoort, string> = {
  uitgaven: 'Uitgaven',
  inkomsten: 'Inkomsten',
  kasstroom: 'Kasstroom',
  vermogen: 'Vermogen',
};

const PERIODEN: ReadonlyArray<{ waarde: Exclude<RapportPeriode, 'eigen'>; label: string }> = [
  { waarde: 'deze-maand', label: 'Deze maand' },
  { waarde: 'vorige-maand', label: 'Vorige maand' },
  { waarde: '3m', label: 'Laatste 3 maanden' },
  { waarde: '6m', label: 'Laatste 6 maanden' },
  { waarde: '12m', label: 'Laatste 12 maanden' },
  { waarde: 'dit-jaar', label: 'Dit jaar' },
];

const PER: ReadonlyArray<{ waarde: RapportPer | undefined; label: string }> = [
  { waarde: undefined, label: 'Automatisch' },
  { waarde: 'dag', label: 'Per dag' },
  { waarde: 'week', label: 'Per week' },
  { waarde: 'maand', label: 'Per maand' },
  { waarde: 'kwartaal', label: 'Per kwartaal' },
  { waarde: 'jaar', label: 'Per jaar' },
];

export const GROEPEER_LABEL: Record<RapportGroepeer, string> = {
  groep: 'Groep',
  categorie: 'Categorie',
  winkel: 'Tegenpartij',
  rekening: 'Rekening',
};

const VELD =
  'mt-1 h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-body outline-none focus:border-ink';

interface Props {
  zoek: RapportZoek;
  opties: Opties | undefined;
  onChange: (nieuw: Partial<RapportZoek>) => void;
}

function periodeTekst(zoek: RapportZoek): string {
  if (zoek.periode === 'eigen' && zoek.van && zoek.tot) return `${korteDatum(zoek.van)} – ${korteDatum(zoek.tot)}`;
  return PERIODEN.find((p) => p.waarde === (zoek.periode ?? '6m'))?.label ?? 'Laatste 6 maanden';
}

/** Soort, periode, indeling en filters van een rapport, als één rij chips. */
export function RapportFilters({ zoek, opties, onChange }: Props) {
  const soort = zoek.soort ?? 'uitgaven';
  const verdeling = soort === 'uitgaven' || soort === 'inkomsten';
  const rekeningen = opties?.rekeningen ?? [];
  const categorieen = (opties?.categorieen ?? []).filter(
    (c) => !c.verborgen && (soort === 'kasstroom' || c.telt === (soort === 'inkomsten' ? 'in' : 'uit')),
  );
  const periodeGekozen = zoek.periode ?? '6m';

  return (
    <div className="mb-5 flex flex-col gap-3">
      <Segmented<RapportSoort>
        label="Soort rapport"
        waarde={soort}
        onChange={(s) => onChange({ soort: s, weergave: undefined, categorie: undefined, winkel: undefined })}
        opties={(['uitgaven', 'inkomsten', 'kasstroom', 'vermogen'] as const).map((s) => ({
          waarde: s,
          label: SOORT_LABEL[s],
        }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterChip label="Periode" waarde={periodeTekst(zoek)}>
          <div>
            {PERIODEN.map((p) => (
              <button
                key={p.waarde}
                type="button"
                data-actief={periodeGekozen === p.waarde}
                className={PANEELKNOP}
                onClick={() => onChange({ periode: p.waarde, van: undefined, tot: undefined })}
              >
                <span className="flex-1">{p.label}</span>
                {periodeGekozen === p.waarde ? <Icon naam="check" maat={16} /> : null}
              </button>
            ))}
            <fieldset className="m-0 mt-1.5 grid grid-cols-2 gap-2 border-0 border-t border-line px-1 pt-3 pb-1">
              <legend className="sr-only">Eigen periode</legend>
              <label className="text-small text-ink-3">
                Van
                <input
                  type="date"
                  className={VELD}
                  value={zoek.periode === 'eigen' ? (zoek.van ?? '') : ''}
                  max={zoek.tot ?? undefined}
                  onChange={(e) => onChange({ periode: 'eigen', van: e.target.value || undefined })}
                />
              </label>
              <label className="text-small text-ink-3">
                Tot en met
                <input
                  type="date"
                  className={VELD}
                  value={zoek.periode === 'eigen' ? (zoek.tot ?? '') : ''}
                  min={zoek.van ?? undefined}
                  onChange={(e) => onChange({ periode: 'eigen', tot: e.target.value || undefined })}
                />
              </label>
            </fieldset>
            {zoek.periode === 'eigen' && !(zoek.van && zoek.tot) ? (
              <p className="m-0 px-2 pt-1 text-small text-ink-3">Kies beide datums; tot die tijd zie je 6 maanden.</p>
            ) : null}
          </div>
        </FilterChip>

        <FilterChip label="Indeling" waarde={PER.find((p) => p.waarde === zoek.per)?.label ?? 'Automatisch'}>
          {PER.map((p) => (
            <button
              key={p.label}
              type="button"
              data-actief={zoek.per === p.waarde}
              className={PANEELKNOP}
              onClick={() => onChange({ per: p.waarde })}
            >
              <span className="flex-1">{p.label}</span>
              {zoek.per === p.waarde ? <Icon naam="check" maat={16} /> : null}
            </button>
          ))}
        </FilterChip>

        {verdeling ? (
          <FilterChip label="Verdeel op" waarde={GROEPEER_LABEL[zoek.groepeer ?? 'groep']}>
            {(Object.keys(GROEPEER_LABEL) as RapportGroepeer[]).map((g) => (
              <button
                key={g}
                type="button"
                data-actief={(zoek.groepeer ?? 'groep') === g}
                className={PANEELKNOP}
                onClick={() => onChange({ groepeer: g })}
              >
                <span className="flex-1">{GROEPEER_LABEL[g]}</span>
                {(zoek.groepeer ?? 'groep') === g ? <Icon naam="check" maat={16} /> : null}
              </button>
            ))}
          </FilterChip>
        ) : null}

        <FilterChip
          label="Rekening"
          waarde={
            zoek.rekening?.length
              ? zoek.rekening.length === 1
                ? (rekeningen.find((r) => r.id === zoek.rekening?.[0])?.naam ?? '1 rekening')
                : meervoud(zoek.rekening.length, 'rekening', 'rekeningen')
              : undefined
          }
          onWis={() => onChange({ rekening: undefined })}
        >
          <MeerkeuzeLijst
            label="Rekeningen"
            keuzes={rekeningen.map((r) => ({ waarde: r.id, label: r.gesloten ? `${r.naam} (gesloten)` : r.naam }))}
            gekozen={zoek.rekening ?? []}
            onChange={(w) => onChange({ rekening: w.length ? w : undefined })}
          />
        </FilterChip>

        {soort !== 'vermogen' ? (
          <FilterChip
            label="Categorie"
            waarde={
              zoek.categorie?.length
                ? zoek.categorie.length === 1
                  ? (categorieen.find((c) => c.id === zoek.categorie?.[0])?.naam ?? '1 categorie')
                  : meervoud(zoek.categorie.length, 'categorie', 'categorieën')
                : undefined
            }
            onWis={() => onChange({ categorie: undefined })}
          >
            <MeerkeuzeLijst
              label="Categorieën"
              zoekbaar
              keuzes={categorieen.map((c) => ({ waarde: c.id, label: c.naam, groep: c.groep }))}
              gekozen={zoek.categorie ?? []}
              onChange={(w) => onChange({ categorie: w.length ? w : undefined })}
            />
          </FilterChip>
        ) : null}

        {soort !== 'vermogen' && zoek.winkel?.length ? (
          <span
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-full border border-ink bg-surface pr-1.5 pl-3.5 text-[13px] font-[540]',
            )}
          >
            <span className="max-w-[240px] truncate">
              Tegenpartij: <span className="font-semibold">{zoek.winkel.join(', ')}</span>
            </span>
            <button
              type="button"
              aria-label="Wis filter Tegenpartij"
              onClick={() => onChange({ winkel: undefined })}
              className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-hover hover:text-ink"
            >
              <Icon naam="x" maat={13} />
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}
