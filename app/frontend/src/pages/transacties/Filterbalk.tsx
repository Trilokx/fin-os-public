import type { Opties, Soort } from '@finos/shared';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import { FilterChip } from '../../components/ui/FilterChip';
import { MeerkeuzeLijst, PANEELKNOP } from '../../components/ui/MeerkeuzeLijst';
import { cx } from '../../lib/cx';
import { euro, korteDatum, meervoud } from '../../lib/format';
import { herkenPeriode, periodeKeuzes } from '../../lib/perioden';
import { aantalFilters, centenUitInvoer, invoerUitCenten, type TransactieFilter } from '../../lib/transactiefilter';

interface Props {
  filter: TransactieFilter;
  onChange: (filter: TransactieFilter) => void;
  opties: Opties | undefined;
}

const SOORTEN: ReadonlyArray<{ waarde: Soort; label: string }> = [
  { waarde: 'uit', label: 'Uitgaven' },
  { waarde: 'in', label: 'Inkomsten' },
  { waarde: 'intern', label: 'Overboekingen en sparen' },
  { waarde: 'geen', label: 'Zonder categorie' },
];

const GROEPSNAAM: Record<string, string> = {
  betalen: 'Betalen',
  sparen: 'Sparen',
  beleggen: 'Beleggen',
  schulden: 'Leningen & kaarten',
  overig: 'Overig',
};

function PeriodePaneel({
  filter,
  vandaag,
  onChange,
}: {
  filter: TransactieFilter;
  vandaag: string;
  onChange: Props['onChange'];
}) {
  const gekozen = herkenPeriode(vandaag, filter.van, filter.tot);
  const veld =
    'h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-body outline-none focus:border-ink';
  return (
    <div>
      {periodeKeuzes(vandaag).map((k) => (
        <button
          key={k.sleutel}
          type="button"
          data-actief={gekozen?.sleutel === k.sleutel}
          className={PANEELKNOP}
          onClick={() => {
            const { van: _van, tot: _tot, ...rest } = filter;
            onChange({ ...rest, ...(k.van ? { van: k.van } : {}), ...(k.tot ? { tot: k.tot } : {}) });
          }}
        >
          <span className="flex-1">{k.label}</span>
          {gekozen?.sleutel === k.sleutel ? <Icon naam="check" maat={16} /> : null}
        </button>
      ))}
      <div className="mt-1.5 grid grid-cols-2 gap-2 border-t border-line px-1 pt-3 pb-1">
        <label className="text-small text-ink-3">
          Van
          <input
            type="date"
            className={cx(veld, 'mt-1')}
            value={filter.van ?? ''}
            max={filter.tot ?? undefined}
            onChange={(e) => {
              const { van: _van, ...rest } = filter;
              onChange({ ...rest, ...(e.target.value ? { van: e.target.value } : {}) });
            }}
          />
        </label>
        <label className="text-small text-ink-3">
          Tot en met
          <input
            type="date"
            className={cx(veld, 'mt-1')}
            value={filter.tot ?? ''}
            min={filter.van ?? undefined}
            onChange={(e) => {
              const { tot: _tot, ...rest } = filter;
              onChange({ ...rest, ...(e.target.value ? { tot: e.target.value } : {}) });
            }}
          />
        </label>
      </div>
    </div>
  );
}

function BedragPaneel({ filter, onChange }: { filter: TransactieFilter; onChange: Props['onChange'] }) {
  const [van, setVan] = useState(invoerUitCenten(filter.min));
  const [tot, setTot] = useState(invoerUitCenten(filter.max));
  // Een filter dat van buiten verandert (wissen, adres) moet ook in de velden terugkomen.
  useEffect(() => setVan(invoerUitCenten(filter.min)), [filter.min]);
  useEffect(() => setTot(invoerUitCenten(filter.max)), [filter.max]);

  const pas = () => {
    const { min: _min, max: _max, ...rest } = filter;
    const nieuwMin = centenUitInvoer(van);
    const nieuwMax = centenUitInvoer(tot);
    onChange({
      ...rest,
      ...(nieuwMin !== undefined ? { min: nieuwMin } : {}),
      ...(nieuwMax !== undefined ? { max: nieuwMax } : {}),
    });
  };
  const opEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') pas();
  };
  const veld =
    'mt-1 h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-body outline-none focus:border-ink';
  return (
    <div className="grid grid-cols-2 gap-2 p-1">
      <label className="text-small text-ink-3">
        Van (€)
        <input
          inputMode="decimal"
          className={veld}
          value={van}
          onChange={(e) => setVan(e.target.value)}
          onBlur={pas}
          onKeyDown={opEnter}
        />
      </label>
      <label className="text-small text-ink-3">
        Tot (€)
        <input
          inputMode="decimal"
          className={veld}
          value={tot}
          onChange={(e) => setTot(e.target.value)}
          onBlur={pas}
          onKeyDown={opEnter}
        />
      </label>
      <p className="col-span-2 m-0 text-micro text-ink-3">Het bedrag zonder teken: € 10 vindt zowel −€ 10 als +€ 10.</p>
    </div>
  );
}

function periodeTekst(filter: TransactieFilter, vandaag: string): string | undefined {
  if (!filter.van && !filter.tot) return undefined;
  const bekend = herkenPeriode(vandaag, filter.van, filter.tot);
  if (bekend) return bekend.label;
  if (filter.van && filter.tot) return `${korteDatum(filter.van)} – ${korteDatum(filter.tot)}`;
  return filter.van ? `vanaf ${korteDatum(filter.van)}` : `t/m ${korteDatum(filter.tot ?? '')}`;
}

function bedragTekst(filter: TransactieFilter): string | undefined {
  const { min, max } = filter;
  if (min === undefined && max === undefined) return undefined;
  const e = (c: number) => euro(c, { dec: c % 100 !== 0 });
  if (min !== undefined && max !== undefined) return `${e(min)} – ${e(max)}`;
  return min !== undefined ? `vanaf ${e(min)}` : `tot ${e(max ?? 0)}`;
}

/**
 * Zoeken en filteren in één rij: een zoekveld en chips voor periode, rekening,
 * categorie, type en bedrag. `/` springt naar het zoekveld.
 */
export function Filterbalk({ filter, onChange, opties }: Props) {
  const [invoer, setInvoer] = useState(filter.q ?? '');
  const vandaag = opties?.vandaag ?? '';

  useEffect(() => setInvoer(filter.q ?? ''), [filter.q]);
  // Pas zoeken na een korte pauze in het typen: elke toetsaanslag een verzoek is zonde.
  useEffect(() => {
    const tekst = invoer.trim();
    if (tekst === (filter.q ?? '')) return;
    const timer = setTimeout(() => {
      const { q: _q, ...rest } = filter;
      onChange({ ...rest, ...(tekst ? { q: tekst } : {}) });
    }, 300);
    return () => clearTimeout(timer);
  }, [invoer, filter, onChange]);

  useEffect(() => {
    const opToets = (e: globalThis.KeyboardEvent) => {
      const el = document.activeElement;
      const typen =
        el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      if (e.key !== '/' || typen || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      document.getElementById('transacties-zoek')?.focus();
    };
    addEventListener('keydown', opToets);
    return () => removeEventListener('keydown', opToets);
  }, []);

  const rekeningen = opties?.rekeningen ?? [];
  const categorieen = opties?.categorieen.filter((c) => !c.verborgen) ?? [];
  const namen = (ids: readonly string[] | undefined, lijst: ReadonlyArray<{ id: string; naam: string }>) =>
    (ids ?? []).map((id) => lijst.find((x) => x.id === id)?.naam ?? id);
  const wis = <K extends keyof TransactieFilter>(...sleutels: K[]) => {
    const kopie = { ...filter };
    for (const s of sleutels) delete kopie[s];
    onChange(kopie);
  };

  const gekozenRekeningen = namen(filter.rekening, rekeningen);
  const gekozenCategorieen = namen(filter.categorie, categorieen);
  const gekozenSoorten = (filter.soort ?? []).map((s) => SOORTEN.find((x) => x.waarde === s)?.label ?? s);
  const veel = (lijst: string[], eenheid: [string, string]) =>
    lijst.length === 0 ? undefined : lijst.length === 1 ? lijst[0] : meervoud(lijst.length, eenheid[0], eenheid[1]);

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="relative">
        <Icon
          naam="search"
          maat={17}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3"
        />
        <input
          id="transacties-zoek"
          type="search"
          value={invoer}
          onChange={(e) => setInvoer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setInvoer('');
              e.currentTarget.blur();
            }
          }}
          placeholder="Zoek op naam, notitie, categorie of bedrag"
          aria-label="Zoeken in transacties"
          className="h-11 w-full rounded-control border border-line-strong bg-surface pr-16 pl-10 text-body shadow-1 outline-none placeholder:text-ink-3 focus:border-ink"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md border border-line bg-hover px-1.5 py-0.5 font-sans text-[11.5px] font-medium text-ink-3 telefoon:hidden">
          /
        </kbd>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterChip label="Periode" waarde={periodeTekst(filter, vandaag)} onWis={() => wis('van', 'tot')}>
          <PeriodePaneel filter={filter} vandaag={vandaag} onChange={onChange} />
        </FilterChip>
        <FilterChip
          label="Rekening"
          waarde={veel(gekozenRekeningen, ['rekening', 'rekeningen'])}
          onWis={() => wis('rekening')}
        >
          <MeerkeuzeLijst
            label="Rekeningen"
            keuzes={rekeningen.map((r) => ({
              waarde: r.id,
              label: r.gesloten ? `${r.naam} (gesloten)` : r.naam,
              groep: GROEPSNAAM[r.groep] ?? r.groep,
            }))}
            gekozen={filter.rekening ?? []}
            onChange={(w) => onChange({ ...filter, rekening: w.length ? w : undefined })}
          />
        </FilterChip>
        <FilterChip
          label="Categorie"
          waarde={veel(gekozenCategorieen, ['categorie', 'categorieën'])}
          onWis={() => wis('categorie')}
        >
          <MeerkeuzeLijst
            label="Categorieën"
            zoekbaar
            keuzes={categorieen.map((c) => ({ waarde: c.id, label: c.naam, groep: c.groep }))}
            gekozen={filter.categorie ?? []}
            onChange={(w) => onChange({ ...filter, categorie: w.length ? w : undefined })}
          />
        </FilterChip>
        <FilterChip label="Type" waarde={veel(gekozenSoorten, ['soort', 'soorten'])} onWis={() => wis('soort')}>
          <MeerkeuzeLijst
            label="Type"
            keuzes={SOORTEN.map((s) => ({ waarde: s.waarde, label: s.label }))}
            gekozen={filter.soort ?? []}
            onChange={(w) => onChange({ ...filter, soort: w.length ? (w as Soort[]) : undefined })}
          />
        </FilterChip>
        <FilterChip label="Bedrag" waarde={bedragTekst(filter)} onWis={() => wis('min', 'max')}>
          <BedragPaneel filter={filter} onChange={onChange} />
        </FilterChip>
        <FilterChip
          label="Eenmalig"
          waarde={filter.eenmalig === undefined ? undefined : filter.eenmalig ? 'alleen eenmalige' : 'zonder eenmalige'}
          onWis={() => wis('eenmalig')}
        >
          {([true, false] as const).map((waarde) => (
            <button
              key={String(waarde)}
              type="button"
              data-actief={filter.eenmalig === waarde}
              className={PANEELKNOP}
              onClick={() => onChange({ ...filter, eenmalig: waarde })}
            >
              <span className="flex-1">{waarde ? 'Alleen eenmalige' : 'Zonder eenmalige'}</span>
              {filter.eenmalig === waarde ? <Icon naam="check" maat={16} /> : null}
            </button>
          ))}
        </FilterChip>
        {aantalFilters(filter) > 0 ? (
          <button
            type="button"
            onClick={() => onChange({})}
            className="ml-1 h-9 rounded-full px-3 text-[13px] font-[540] text-ink-3 hover:bg-hover hover:text-ink"
          >
            Wis alle filters
          </button>
        ) : null}
      </div>
    </div>
  );
}
