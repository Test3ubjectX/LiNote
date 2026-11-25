/**
 * Toolbar colour palettes. Values are plain `#rrggbb` strings because the schema's
 * `text_color`/`highlight` marks validate them with `normalizeHexColour`.
 */
export interface ColourSwatch {
  readonly value: string;
  readonly label: string;
}

export const DEFAULT_TEXT_COLOUR = '#1c2430';
export const DEFAULT_HIGHLIGHT_COLOUR = '#fef08a';

/** Text colours stay dark enough to read on both the light and dark editor. */
export const TEXT_COLOUR_SWATCHES: readonly ColourSwatch[] = [
  { value: DEFAULT_TEXT_COLOUR, label: 'Ink' },
  { value: '#6b7280', label: 'Grey' },
  { value: '#b42318', label: 'Red' },
  { value: '#c2410c', label: 'Orange' },
  { value: '#a16207', label: 'Amber' },
  { value: '#15803d', label: 'Green' },
  { value: '#0f766e', label: 'Teal' },
  { value: '#1d4ed8', label: 'Blue' },
  { value: '#6d28d9', label: 'Violet' },
  { value: '#be185d', label: 'Pink' },
];

/** Highlights are pale so the text drawn over them keeps its contrast. */
export const HIGHLIGHT_SWATCHES: readonly ColourSwatch[] = [
  { value: DEFAULT_HIGHLIGHT_COLOUR, label: 'Yellow' },
  { value: '#fde68a', label: 'Amber' },
  { value: '#fed7aa', label: 'Orange' },
  { value: '#fecaca', label: 'Red' },
  { value: '#fbcfe8', label: 'Pink' },
  { value: '#ddd6fe', label: 'Violet' },
  { value: '#bfdbfe', label: 'Blue' },
  { value: '#99f6e4', label: 'Teal' },
  { value: '#bbf7d0', label: 'Green' },
  { value: '#e5e7eb', label: 'Grey' },
];
