import type { Logo } from '@finos/shared';
import { useState } from 'react';
import { categorieIcoon } from '../../lib/categorieIcoon';
import { cx } from '../../lib/cx';
import { logoAdres } from '../../lib/logos';
import { Icon } from '../icons/Icon';

/** Zeven rustige tinten uit de tokens; de achtste is voor overboekingen. */
const TINTEN = [
  'bg-t0-bg text-t0-fg',
  'bg-t1-bg text-t1-fg',
  'bg-t2-bg text-t2-fg',
  'bg-t3-bg text-t3-fg',
  'bg-t4-bg text-t4-fg',
  'bg-t5-bg text-t5-fg',
  'bg-t6-bg text-t6-fg',
] as const;

/** Dezelfde naam krijgt altijd dezelfde tint, zodat je een winkel in de lijst terugherkent. */
export function tintVan(tekst: string): number {
  let hash = 0;
  for (const teken of tekst.toLowerCase()) hash = (hash * 31 + (teken.codePointAt(0) ?? 0)) >>> 0;
  return hash % TINTEN.length;
}

/** De eerste letter of het eerste cijfer van een naam, in hoofdletter. */
export function initiaal(naam: string): string {
  return naam.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? '•';
}

interface Props {
  naam: string;
  /** Geld tussen eigen rekeningen: een pijlenicoon als er geen banklogo is. */
  overboeking?: boolean;
  /** Het logo dat de server herkende; dat gaat voor alles. */
  logo?: Logo | null;
  /** Zonder logo: een icoon bij de categorie, op de tint van de groep (dezelfde als het categorielabel). */
  categorie?: string | null;
  groep?: string | null;
  maat?: 'sm' | 'md' | 'lg';
  className?: string;
}

const MAAT = { sm: 'size-7 text-[12px]', md: 'size-9 text-[14px]', lg: 'size-12 text-[18px]' } as const;
const PIXELS = { sm: 28, md: 36, lg: 48 } as const;
const ICOON = { sm: 14, md: 17, lg: 22 } as const;

/**
 * Het gezicht van een transactie: het logo van het merk of de bank als de app
 * dat herkent, anders een icoon bij de categorie, anders de initiaal op een
 * tint. Alle logo's zitten in de app zelf: niets wordt van buiten opgehaald,
 * want dat zou elke naam die je bekijkt naar derden lekken.
 */
export function Avatar({
  naam,
  overboeking = false,
  logo = null,
  categorie = null,
  groep = null,
  maat = 'md',
  className,
}: Props) {
  // Lukt het laden van het logo niet, dan valt de avatar terug op icoon of initiaal.
  const [kapot, setKapot] = useState<Logo | null>(null);
  const icoon = overboeking ? 'swap' : categorieIcoon(categorie, groep);
  const basis = cx('grid flex-none place-items-center rounded-full font-semibold select-none', MAAT[maat], className);
  if (logo && kapot !== logo) {
    return (
      <span aria-hidden="true" className={cx(basis, 'overflow-hidden bg-white ring-1 ring-line')}>
        <img
          src={logoAdres(logo)}
          alt=""
          data-logo={logo}
          width={PIXELS[maat]}
          height={PIXELS[maat]}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover"
          onError={() => setKapot(logo)}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx(
        basis,
        overboeking
          ? 'bg-t7-bg text-t7-fg'
          : (TINTEN[tintVan(icoon ? (groep ?? categorie ?? naam) : naam)] ?? TINTEN[0]),
      )}
    >
      {icoon ? <Icon naam={icoon} maat={ICOON[maat]} /> : initiaal(naam)}
    </span>
  );
}
