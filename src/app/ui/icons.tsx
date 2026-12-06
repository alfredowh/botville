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

/** A gamepad: drive the robot yourself. */
export const IconGamepad = ({ size = 14 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M6 9h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15 14H9l-1.6 1.8A3 3 0 0 1 2 14v-1a4 4 0 0 1 4-4z" />
    <path d="M7 11.5v3M5.5 13h3M15.5 12h.01M17.5 14h.01" />
  </Svg>
);

/** Drive modes and inputs (DrivePanel): footsteps (walk), an open hand (hands), a keyboard, a
 * finger tapping (touch); the gamepad is IconGamepad. */
export const IconWalk = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M7.5 4.5c1.6 0 2.5 1.6 2.5 3.6S9 12 7.5 12 5 10.1 5 8.1s.9-3.6 2.5-3.6z" />
    <path d="M6 15h3v1.5a1.5 1.5 0 0 1-3 0z" />
    <path d="M16.5 8.5c1.6 0 2.5 1.6 2.5 3.6S18 16 16.5 16 14 14.1 14 12.1s.9-3.6 2.5-3.6z" />
    <path d="M15 19h3v.5a1.5 1.5 0 0 1-3 0z" />
  </Svg>
);

export const IconHand = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M11 10.5v-6a1.5 1.5 0 0 1 3 0V11" />
    <path d="M14 10.5v-4a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7 6 6 0 0 1-5.2-3L3.5 15a1.5 1.5 0 0 1 2.6-1.5L8 16" />
  </Svg>
);

export const IconKeyboard = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8" />
  </Svg>
);

export const IconTouch = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M10 13V6.5a1.5 1.5 0 0 1 3 0V12l3.6.8A2 2 0 0 1 18.1 15l-.8 4.3a2 2 0 0 1-2 1.7h-4.6a2 2 0 0 1-1.6-.8L6.4 17a1.5 1.5 0 0 1 2.2-2L10 16" />
    <path d="M7.5 6.5a4 4 0 0 1 8 0" />
  </Svg>
);

/** An eye: look through the robot's eyes. */
export const IconEye = () => (
  <Svg size={14}>
    <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </Svg>
);

/** A backpack: what the robots carry. */
export const IconBag = () => (
  <Svg>
    <path d="M6 9a6 6 0 0 1 12 0v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" />
    <path d="M9 9V6a3 3 0 0 1 6 0v3M9 15h6" />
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

/** Botville mark: a house whose window is a robot face. The face
 * looks around and the eyes blink (styles.css `.logo-*`; the loading screen in index.html has
 * the same drawing and motion). */
export const Logo = ({ size = 22 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 11l9-7.5 9 7.5v10H3z" fill="var(--accent)" />
    <g className="logo-face">
      <rect x="7.5" y="11" width="9" height="6.5" rx="2" fill="#fff" />
      <g className="logo-look">
        <g className="logo-eyes">
          <circle cx="10.2" cy="14.2" r="1.1" fill="var(--text)" />
          <circle cx="13.8" cy="14.2" r="1.1" fill="var(--text)" />
        </g>
      </g>
    </g>
  </svg>
);

/** White glyph of the G1, drawn on its colour in portraits. */
export function RobotGlyph({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="#fff">
      <circle cx="12" cy="5.5" r="3" />
      <rect x="8" y="9.5" width="8" height="7" rx="2" />
      <rect x="8.6" y="17" width="2.4" height="5" rx="1" />
      <rect x="13" y="17" width="2.4" height="5" rx="1" />
      <rect x="5" y="10" width="2.2" height="6" rx="1" />
      <rect x="16.8" y="10" width="2.2" height="6" rx="1" />
    </svg>
  );
}

/** A resident's face and shoulders, in their skin and hair colours (a bun for Mika). */
export function PersonGlyph({
  hair,
  skin,
  bun = false,
  size = 28,
}: {
  hair: string;
  skin: string;
  bun?: boolean;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 23c0-5 3.6-8 8-8s8 3 8 8z" fill="#fff" opacity="0.9" />
      {bun && <circle cx="12" cy="3.2" r="2.6" fill={hair} />}
      <circle cx="12" cy="9.5" r="5" fill={skin} />
      <path
        d="M6.8 9.2C6.8 5.6 9 4 12 4s5.2 1.6 5.2 5.2c-1.6-1.4-3.4-2-5.2-2s-3.6.6-5.2 2z"
        fill={hair}
      />
    </svg>
  );
}

/** A speaker with sound waves (sound on), or crossed out (muted). */
export function IconSound({ muted = false }: { muted?: boolean }) {
  return (
    <Svg>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      {muted ? (
        <path d="M17 9l5 6M22 9l-5 6" />
      ) : (
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
      )}
    </Svg>
  );
}

/** A chevron pointing up or down (show or hide a panel). */
export const IconChevron = ({ dir }: { dir: "up" | "down" }) => (
  <Svg>
    <path d={dir === "up" ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
  </Svg>
);
