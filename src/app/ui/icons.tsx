import type { ReactNode } from "react";

/** Small line icons drawn for Botville (currentColor, 24-unit grid). */
function Svg({ size = 18, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconPause = () => (
  <Svg>
    <path d="M8 5v14M16 5v14" />
  </Svg>
);

/** One, two or three play triangles for normal, fast and fastest. */
export function IconPlay({ n = 1 }: { n?: 1 | 2 | 3 }) {
  const w = 7;
  const x0 = 12 - (n * w) / 2;
  return (
    <Svg>
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={`M${x0 + i * w} 6l${w} 6l-${w} 6z`} fill="currentColor" stroke="none" />
      ))}
    </Svg>
  );
}

export const IconInfo = ({ size = 16 }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v6M12 7.5v.5" />
  </Svg>
);

export const IconList = () => (
  <Svg>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </Svg>
);

export const IconChart = () => (
  <Svg>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Svg>
);

export const IconHouse = () => (
  <Svg>
    <path d="M3 11l9-7 9 7M5 9.5V20h14V9.5" />
  </Svg>
);

export const IconHammer = () => (
  <Svg>
    <path d="M14 6l4 4M4 20l9-9M12 4l6 6-2 2-6-6z" />
  </Svg>
);

export const IconClose = () => (
  <Svg size={16}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

export const IconBolt = ({ size = 12 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M13 3L5 14h6l-1 7 8-11h-6z" fill="currentColor" stroke="none" />
  </Svg>
);

/** Botville mark: a house whose window is a robot face. */
export const Logo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 11l9-7.5 9 7.5v10H3z" fill="var(--accent)" />
    <rect x="7.5" y="11" width="9" height="6.5" rx="2" fill="#fff" />
    <circle cx="10.2" cy="14.2" r="1.1" fill="var(--text)" />
    <circle cx="13.8" cy="14.2" r="1.1" fill="var(--text)" />
    <path d="M12 3.5V1.5" stroke="var(--text)" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** White glyph of an embodiment, drawn on its colour in portraits. */
export function RobotGlyph({ type, size = 26 }: { type: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="#fff">
      {type === "humanoid" || type === "g1" ? (
        <>
          <circle cx="12" cy="5.5" r="3" />
          <rect x="8" y="9.5" width="8" height="7" rx="2" />
          <rect x="8.6" y="17" width="2.4" height="5" rx="1" />
          <rect x="13" y="17" width="2.4" height="5" rx="1" />
          <rect x="5" y="10" width="2.2" height="6" rx="1" />
          <rect x="16.8" y="10" width="2.2" height="6" rx="1" />
        </>
      ) : type === "sweeper" ? (
        <>
          <ellipse cx="12" cy="14" rx="9" ry="5" />
          <circle cx="12" cy="12.5" r="2" fill="rgba(0,0,0,0.25)" />
        </>
      ) : (
        <>
          <rect x="4" y="13" width="12" height="5" rx="1.5" />
          <circle cx="7" cy="19.5" r="2" />
          <circle cx="13" cy="19.5" r="2" />
          <path
            d="M12 13V7l5-2.5"
            stroke="#fff"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M17 4.5l3 1.5-1 2" stroke="#fff" strokeWidth="2" fill="none" />
        </>
      )}
    </svg>
  );
}
