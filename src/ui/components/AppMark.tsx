/**
 * The application icon, drawn inline so it needs no image request — the
 * production CSP keeps `img-src 'none'` — and stays crisp at any size.
 * Shapes and gradients mirror `src-tauri/icons/linote.svg`; `AppMark.test.tsx`
 * fails if the two drift apart.
 *
 * The artwork is two stacked sheets with a ribbon marker. The mark is shown at
 * 16 px, so its strokes are heavier than the packaged vector's: the icon's
 * 2.6-unit outline would render as a sub-pixel hairline at that size.
 */
export const APP_MARK_GRADIENT = [
  { offset: 0, colour: '#fffaf1' },
  { offset: 0.55, colour: '#f4e5d0' },
  { offset: 1, colour: '#e2cbb0' },
] as const;

/** Mid tone of the paper gradient; also the flat colour used in documentation. */
export const APP_MARK_COLOUR = '#f4e5d0';

const APP_MARK_SHAPES = {
  backSheet: 'M16 7H41A4 4 0 0 1 45 11V47A4 4 0 0 1 41 51H16A4 4 0 0 1 12 47V11A4 4 0 0 1 16 7Z',
  frontSheet: 'M24 13H48A4 4 0 0 1 52 17V53A4 4 0 0 1 48 57H24A4 4 0 0 1 20 53V17A4 4 0 0 1 24 13Z',
  ribbon: 'M40 13h8v14l-4-3.4-4 3.4Z',
  rules: ['M26 30h17', 'M26 38h12'],
} as const;

const ICON_STROKE = '#2b2119';

export function AppMark() {
  const { backSheet, frontSheet, ribbon, rules } = APP_MARK_SHAPES;
  return (
    <svg
      className="tab-bar-mark"
      viewBox="0 0 64 64"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id="linote-mark-paper"
          x1="22"
          y1="13"
          x2="52"
          y2="57"
          gradientUnits="userSpaceOnUse"
        >
          {APP_MARK_GRADIENT.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.colour} />
          ))}
        </linearGradient>
        <linearGradient
          id="linote-mark-back"
          x1="9"
          y1="7"
          x2="45"
          y2="51"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset={0} stopColor="#c06531" />
          <stop offset={1} stopColor="#8f4518" />
        </linearGradient>
        <linearGradient
          id="linote-mark-ribbon"
          x1="40"
          y1="13"
          x2="48"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset={0} stopColor="#f2a471" />
          <stop offset={1} stopColor="#c2612c" />
        </linearGradient>
        <filter id="linote-mark-shadow" x="-30%" y="-25%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.1" floodColor="#3a1b06" floodOpacity="0.35" />
        </filter>
      </defs>
      <g filter="url(#linote-mark-shadow)">
        <path
          d={backSheet}
          fill="url(#linote-mark-back)"
          stroke={ICON_STROKE}
          strokeWidth={3.6}
          strokeLinejoin="round"
          transform="rotate(-6 28.5 29)"
        />
        <path
          d={frontSheet}
          fill="url(#linote-mark-paper)"
          stroke={ICON_STROKE}
          strokeWidth={3.8}
          strokeLinejoin="round"
        />
        {rules.map((d) => (
          <path key={d} d={d} stroke={ICON_STROKE} strokeWidth={4} strokeLinecap="round" />
        ))}
        <path
          d={ribbon}
          fill="url(#linote-mark-ribbon)"
          stroke={ICON_STROKE}
          strokeWidth={3.6}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
