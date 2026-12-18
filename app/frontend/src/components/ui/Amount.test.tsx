import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Amount, Delta, KeyFigure } from './Amount';

describe('Amount', () => {
  it('schrijft het bedrag met teken en in gelijke cijferbreedte', () => {
    render(<Amount centen={-123_456} />);
    const el = screen.getByText('−€ 1.234,56');
    expect(el).toHaveClass('num');
  });

  it('kleurt met `auto` alleen positieve bedragen groen', () => {
    render(
      <>
        <Amount centen={2_200} opties={{ plus: true }} toon="auto" />
        <Amount centen={-2_200} toon="auto" />
      </>,
    );
    expect(screen.getByText('+€ 22,00')).toHaveClass('text-in-ink');
    expect(screen.getByText('−€ 22,00')).not.toHaveClass('text-in-ink');
  });
});

describe('KeyFigure', () => {
  it('toont euro’s groot en centen klein, maar leest het bedrag heel voor', () => {
    const { container } = render(<KeyFigure centen={-11_736_360} />);
    // Schermlezers krijgen het hele bedrag; de opgedeelde weergave is voor het oog.
    expect(screen.getByText('−€ 117.363,60')).toHaveClass('sr-only');
    const visueel = container.querySelector('[aria-hidden="true"]');
    expect(visueel).toHaveTextContent('−€117.363,60');
  });
});

describe('Delta', () => {
  it('kiest richting, kleur en pijl op basis van het teken, met de tekst erbij', () => {
    const { container, rerender } = render(<Delta centen={500}>+€ 5 sinds gisteren</Delta>);
    expect(screen.getByText('+€ 5 sinds gisteren')).toHaveClass('bg-in-wash');
    expect(container.querySelector('svg')).toBeInTheDocument();

    rerender(<Delta centen={-500}>−€ 5 sinds gisteren</Delta>);
    expect(screen.getByText('−€ 5 sinds gisteren')).toHaveClass('bg-out-wash');

    rerender(<Delta centen={0}>gelijk</Delta>);
    expect(screen.getByText('gelijk')).toHaveClass('bg-hover');
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });
});
