import fs from 'node:fs';
import path from 'node:path';
import { LOGOS } from '@finos/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Avatar, initiaal, tintVan } from './Avatar';
import { Sparkline } from './Sparkline';

describe('initiaal', () => {
  it('neemt de eerste letter of het eerste cijfer in hoofdletter', () => {
    expect(initiaal('albert heijn')).toBe('A');
    expect(initiaal('  ÉCLAIR')).toBe('É');
    expect(initiaal('24 Kitchen')).toBe('2');
  });

  it('geeft een stip als er niets bruikbaars in staat', () => {
    expect(initiaal('')).toBe('•');
    expect(initiaal('***')).toBe('•');
  });
});

describe('tintVan', () => {
  it('geeft dezelfde naam altijd dezelfde tint, ongeacht hoofdletters', () => {
    expect(tintVan('Albert Heijn')).toBe(tintVan('albert heijn'));
    fc.assert(
      fc.property(fc.string(), (naam) => {
        const eerste = tintVan(naam);
        expect(tintVan(naam)).toBe(eerste);
      }),
    );
  });

  it('blijft binnen de zeven tinten voor winkels', () => {
    fc.assert(
      fc.property(fc.string(), (naam) => {
        const t = tintVan(naam);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(7);
      }),
    );
  });
});

describe('Avatar', () => {
  it('toont de initiaal en is voor schermlezers verborgen: de naam staat er altijd naast', () => {
    const { container } = render(<Avatar naam="Jumbo" />);
    expect(screen.getByText('J')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('toont bij een overboeking een icoon in plaats van een letter', () => {
    const { container } = render(<Avatar naam="Overboeking naar Buffer" overboeking />);
    expect(screen.queryByText('O')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('Avatar met logo of categorie', () => {
  it('toont het meegeleverde logo van een merk', () => {
    const { container } = render(<Avatar naam="Albert Heijn" logo="albertheijn" categorie="Boodschappen" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('data-logo', 'albertheijn');
    expect(img?.getAttribute('src')).toMatch(/logos\/albertheijn\.png$/);
    expect(img).toHaveAttribute('alt', '');
  });

  it('valt terug op het categorie-icoon als het logo niet laadt', () => {
    const { container } = render(<Avatar naam="Albert Heijn" logo="albertheijn" categorie="Boodschappen" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('valt zonder logo terug op een icoon bij de categorie, en zonder bekende categorie op de initiaal', () => {
    const { container } = render(<Avatar naam="Kapsalon Mo" categorie="Verzorging" groep="Gezondheid & verzorging" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText('K')).not.toBeInTheDocument();
    render(<Avatar naam="Zomaar" categorie="Iets nieuws" groep="Ook nieuw" />);
    expect(screen.getByText('Z')).toBeInTheDocument();
  });

  it('heeft voor elk logo van de server een afbeelding in public/logos', () => {
    const map = path.resolve(__dirname, '../../../public/logos');
    for (const logo of LOGOS) expect(fs.existsSync(path.join(map, `${logo}.png`)), logo).toBe(true);
  });
});

describe('Sparkline', () => {
  it('tekent niets bij minder dan twee punten', () => {
    const { container } = render(<Sparkline waarden={[5]} />);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('tekent een lijn met een punt aan het eind', () => {
    const { container } = render(<Sparkline waarden={[1, 3, 2, 5]} />);
    expect(container.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(4);
    expect(container.querySelectorAll('circle')).toHaveLength(1);
  });

  it('zet een vlak verloop midden in het vak, niet onderaan', () => {
    const { container } = render(<Sparkline waarden={[7, 7, 7]} />);
    const ys = container
      .querySelector('polyline')
      ?.getAttribute('points')
      ?.split(' ')
      .map((p) => Number(p.split(',')[1]));
    expect(new Set(ys)).toEqual(new Set([14]));
  });

  it('houdt alle punten binnen het vak', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -1e9, max: 1e9 }), { minLength: 2, maxLength: 60 }), (waarden) => {
        const { container, unmount } = render(<Sparkline waarden={waarden} />);
        const punten = container.querySelector('polyline')?.getAttribute('points')?.split(' ') ?? [];
        for (const p of punten) {
          const [x, y] = p.split(',').map(Number);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(88);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(28);
        }
        unmount();
      }),
      { numRuns: 30 },
    );
  });
});
