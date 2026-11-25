/**
 * The application icon glyph (Lucide `notepad-text`, ISC) drawn inline so it needs
 * no image request — the production CSP keeps `img-src 'none'` — and stays crisp at
 * any size. Shapes, gradient and bevel offsets mirror `src-tauri/icons/notepad-text.svg`;
 * `AppMark.test.tsx` fails if the two drift apart.
 */
export const APP_MARK_GRADIENT = [
  { offset: 0, colour: '#f3b98f' },
  { offset: 0.5, colour: '#d0854f' },
  { offset: 1, colour: '#a95a22' },
] as const;

/** Mid tone of the face gradient; also the flat colour used in documentation. */
export const APP_MARK_COLOUR = '#d0854f';

const GLYPH_PATHS = ['M8 2v4', 'M12 2v4', 'M16 2v4', 'M8 10h6', 'M8 14h8', 'M8 18h5'];
const GLYPH_RECT = { width: 16, height: 18, x: 4, y: 4, rx: 2 };

/** The glyph outline: the three spiral rings, the page and its ruled lines. */
function GlyphShapes() {
  return (
    <>
      {GLYPH_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
      <rect {...GLYPH_RECT} />
    </>
  );
}

export function AppMark() {
  return (
    <svg
      className="tab-bar-mark"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id="linote-mark-face"
          x1="6"
          y1="2"
          x2="20"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          {APP_MARK_GRADIENT.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.colour} />
          ))}
        </linearGradient>
        <filter id="linote-mark-shadow" x="-25%" y="-25%" width="150%" height="155%">
          <feDropShadow
            dx="0"
            dy="0.55"
            stdDeviation="0.45"
            floodColor="#3a1b06"
            floodOpacity="0.5"
          />
        </filter>
      </defs>
      {/* Depth lives in the stacked copies so the mark still reads without filters. */}
      <g filter="url(#linote-mark-shadow)">
        <g stroke="#7d4117" strokeOpacity={0.55} transform="translate(0.55 0.7)">
          <GlyphShapes />
        </g>
        <g stroke="#ffdcbc" strokeOpacity={0.7} transform="translate(-0.34 -0.34)">
          <GlyphShapes />
        </g>
        <g stroke="url(#linote-mark-face)">
          <GlyphShapes />
        </g>
      </g>
    </svg>
  );
}
