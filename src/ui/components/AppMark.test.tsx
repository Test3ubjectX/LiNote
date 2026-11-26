import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import iconSource from '../../../src-tauri/icons/linote.svg?raw';
import { APP_MARK_COLOUR, APP_MARK_GRADIENT } from './appMarkArtwork';
import { AppMark } from './AppMark';

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function gradientStops(source: string, id: string): Array<{ offset: string; colour: string }> {
  const block = source.match(
    new RegExp(`<linearGradient id="${id}"[^>]*>([\\s\\S]*?)</linearGradient>`),
  )?.[1];
  if (!block) return [];
  return [...block.matchAll(/<stop offset="([\d.]+)" stop-color="(#[0-9a-f]{6})"/g)].map(
    (match) => ({ offset: match[1] as string, colour: match[2] as string }),
  );
}

describe('AppMark', () => {
  it('draws the same shapes as the packaged icon', () => {
    const { container } = render(<AppMark />);
    const svg = container.querySelector('svg');

    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');

    const sourcePaths = unique(
      [...iconSource.matchAll(/ d="([^"]+)"/g)].map((match) => match[1] as string),
    );
    const renderedPaths = unique(
      [...container.querySelectorAll('path')].map((path) => path.getAttribute('d') as string),
    );

    expect(renderedPaths).toEqual(sourcePaths);
    expect(renderedPaths).toHaveLength(5);
  });

  it('keeps the back sheet, front sheet, rules and ribbon in their layers', () => {
    const { container } = render(<AppMark />);
    const paths = [...container.querySelectorAll('svg > g > path')];

    expect(paths.map((path) => path.getAttribute('fill'))).toEqual([
      'url(#linote-mark-back)',
      'url(#linote-mark-paper)',
      null,
      null,
      'url(#linote-mark-ribbon)',
    ]);
    expect(paths.map((path) => path.getAttribute('transform'))).toEqual([
      'rotate(-6 28.5 29)',
      null,
      null,
      null,
      null,
    ]);
  });

  it('shades the paper with the same gradient as the packaged icon', () => {
    const { container } = render(<AppMark />);
    const renderedStops = [...container.querySelectorAll('linearGradient')]
      .find((gradient) => gradient.getAttribute('id') === 'linote-mark-paper')
      ?.querySelectorAll('stop');

    const stops = [...(renderedStops ?? [])].map((stop) => ({
      offset: stop.getAttribute('offset'),
      colour: stop.getAttribute('stop-color'),
    }));

    expect(stops).toEqual(
      APP_MARK_GRADIENT.map((stop) => ({ offset: String(stop.offset), colour: stop.colour })),
    );
    expect(APP_MARK_COLOUR).toBe(APP_MARK_GRADIENT[1].colour);

    expect(gradientStops(iconSource, 'linote-paper')).toEqual(
      APP_MARK_GRADIENT.map((stop) => ({ offset: String(stop.offset), colour: stop.colour })),
    );
  });
});
