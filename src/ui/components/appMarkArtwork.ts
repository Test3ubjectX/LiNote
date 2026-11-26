/**
 * Geometry and colours of the inline application mark. Kept apart from the
 * component so `AppMark.tsx` exports only a component: a module that mixes the
 * two defeats React Fast Refresh, which replaces a module only when every
 * export is a component.
 *
 * Shapes and gradients mirror `src-tauri/icons/linote.svg`; `AppMark.test.tsx`
 * fails if the two drift apart. The mark is shown at 16 px, so its strokes are
 * heavier than the packaged vector's: the icon's 2.6-unit outline would render
 * as a sub-pixel hairline at that size.
 */
export const APP_MARK_GRADIENT = [
  { offset: 0, colour: '#fffaf1' },
  { offset: 0.55, colour: '#f4e5d0' },
  { offset: 1, colour: '#e2cbb0' },
] as const;

/** Mid tone of the paper gradient; also the flat colour used in documentation. */
export const APP_MARK_COLOUR = '#f4e5d0';

export const APP_MARK_SHAPES = {
  backSheet: 'M16 7H41A4 4 0 0 1 45 11V47A4 4 0 0 1 41 51H16A4 4 0 0 1 12 47V11A4 4 0 0 1 16 7Z',
  frontSheet: 'M24 13H48A4 4 0 0 1 52 17V53A4 4 0 0 1 48 57H24A4 4 0 0 1 20 53V17A4 4 0 0 1 24 13Z',
  ribbon: 'M40 13h8v14l-4-3.4-4 3.4Z',
  rules: ['M26 30h17', 'M26 38h12'],
} as const;

export const APP_MARK_STROKE = '#2b2119';
