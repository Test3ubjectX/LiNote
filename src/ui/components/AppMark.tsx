import { APP_MARK_GRADIENT, APP_MARK_SHAPES, APP_MARK_STROKE } from './appMarkArtwork';

/**
 * The application icon, drawn inline so it needs no image request — the
 * production CSP keeps `img-src 'none'` — and stays crisp at any size.
 */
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
          stroke={APP_MARK_STROKE}
          strokeWidth={3.6}
          strokeLinejoin="round"
          transform="rotate(-6 28.5 29)"
        />
        <path
          d={frontSheet}
          fill="url(#linote-mark-paper)"
          stroke={APP_MARK_STROKE}
          strokeWidth={3.8}
          strokeLinejoin="round"
        />
        {rules.map((d) => (
          <path key={d} d={d} stroke={APP_MARK_STROKE} strokeWidth={4} strokeLinecap="round" />
        ))}
        <path
          d={ribbon}
          fill="url(#linote-mark-ribbon)"
          stroke={APP_MARK_STROKE}
          strokeWidth={3.6}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
