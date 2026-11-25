import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import iconSource from '../../../src-tauri/icons/notepad-text.svg?raw';
import { APP_MARK_COLOUR, APP_MARK_GRADIENT, AppMark } from './AppMark';

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

describe('AppMark', () => {
  it('draws the same glyph shapes as the packaged icon', () => {
    const { container } = render(<AppMark />);
    const svg = container.querySelector('svg');

    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');

    // The icon stacks three copies of the glyph for depth; the mark must use the
    // same outline, so compare the distinct path data rather than the count.
    const sourcePaths = unique(
      [...iconSource.matchAll(/ d="([^"]+)"/g)].map((match) => match[1] as string),
    );
    const renderedPaths = unique(
      [...container.querySelectorAll('path')].map((path) => path.getAttribute('d') as string),
    );

    expect(renderedPaths).toEqual(sourcePaths);
    expect(
      unique([...container.querySelectorAll('rect')].map((rect) => rect.outerHTML)),
    ).toHaveLength(1);
  });

  it('bevels the glyph with the same gradient as the packaged icon', () => {
    const { container } = render(<AppMark />);
    const renderedStops = [...container.querySelectorAll('linearGradient stop')].map((stop) => ({
      offset: stop.getAttribute('offset'),
      colour: stop.getAttribute('stop-color'),
    }));

    expect([...container.querySelectorAll('linearGradient')]).toHaveLength(1);
    expect(renderedStops.map((stop) => stop.colour)).toEqual(
      APP_MARK_GRADIENT.map((stop) => stop.colour),
    );
    expect(APP_MARK_COLOUR).toBe(APP_MARK_GRADIENT[1].colour);

    const sourceStops = [
      ...iconSource.matchAll(/<stop offset="([\d.]+)" stop-color="(#[0-9a-f]{6})"/g),
    ];
    expect(sourceStops.map((match) => match[2])).toEqual(
      APP_MARK_GRADIENT.map((stop) => stop.colour),
    );
  });

  it('keeps depth in the shapes, not only in a filter', () => {
    const { container } = render(<AppMark />);
    const groups = [...container.querySelectorAll('svg > g > g')];

    // A dark extrusion and a light rim sit behind the gradient face.
    expect(groups.map((group) => group.getAttribute('transform'))).toEqual([
      'translate(0.55 0.7)',
      'translate(-0.34 -0.34)',
      null,
    ]);
    expect(groups.map((group) => group.getAttribute('stroke'))).toEqual([
      '#7d4117',
      '#ffdcbc',
      'url(#linote-mark-face)',
    ]);
  });
});
