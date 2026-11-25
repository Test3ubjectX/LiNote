export type Alignment = 'left' | 'center' | 'right';

export const ALIGNMENTS: readonly Alignment[] = ['left', 'center', 'right'];

export function isAlignment(value: unknown): value is Alignment {
  return value === 'left' || value === 'center' || value === 'right';
}

export const FONT_FAMILIES = [
  {
    id: 'sans',
    label: 'Sans',
    stack: "'Noto Sans', 'Segoe UI', 'DejaVu Sans', system-ui, sans-serif",
  },
  {
    id: 'serif',
    label: 'Serif',
    stack: "'Noto Serif', 'DejaVu Serif', Georgia, serif",
  },
  {
    id: 'mono',
    label: 'Mono',
    stack: "'DejaVu Sans Mono', 'Cascadia Code', 'JetBrains Mono', monospace",
  },
] as const;

export type FontFamilyId = (typeof FONT_FAMILIES)[number]['id'];

export function isFontFamilyId(value: unknown): value is FontFamilyId {
  return FONT_FAMILIES.some((family) => family.id === value);
}

export function fontFamilyStack(value: unknown): string {
  return FONT_FAMILIES.find((family) => family.id === value)?.stack ?? FONT_FAMILIES[0].stack;
}

export const FONT_SIZES = [12, 14, 16, 18, 24, 32] as const;
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 72;

/** Font sizes are stored as integer CSS pixels within a bounded range. */
export function normalizeFontSize(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2}(?:\.\d)?)px$/.exec(value.trim());
  if (!match) return null;
  const size = Number(match[1]);
  if (!Number.isFinite(size) || size < MIN_FONT_SIZE || size > MAX_FONT_SIZE) return null;
  return `${size}px`;
}

/** Accepts #rgb, #rrggbb, or rgb()/rgba() and returns canonical #rrggbb. */
export function normalizeHexColour(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(trimmed);
  if (hex) {
    const digits = hex[1];
    if (!digits) return null;
    if (digits.length === 3) {
      return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
    }
    return `#${digits}`;
  }

  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/.exec(trimmed);
  if (rgb) {
    const channels = [rgb[1], rgb[2], rgb[3]].map((channel) =>
      Math.min(255, Math.max(0, Number(channel))),
    );
    return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  }

  return null;
}

function relativeLuminance(color: string): number {
  const hex = normalizeHexColour(color);
  if (!hex) return 0;
  const channels = [1, 3, 5].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

/** Readable foreground for a highlight/background colour, independent of theme. */
export function readableTextColour(background: string): string {
  if (!normalizeHexColour(background)) return '#101318';
  const luminance = relativeLuminance(background);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return darkContrast >= whiteContrast ? '#101318' : '#ffffff';
}
