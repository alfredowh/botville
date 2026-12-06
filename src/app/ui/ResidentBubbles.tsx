// Speech and thought bubbles beside the residents' heads, pictures instead of words: a speech
// bubble while they ask for something (a glass of water: a drink, please), a thought bubble for a
// moment when they decide what to do next (a suitcase: off to work, a fork and spoon: something to
// eat). Original line icons. Placed every frame by TagProjector (src/app/scene/tags.ts).
import { type ReactElement, useRef } from "react";
import type { ResidentState } from "../../core/resident";
import { residentBubbles } from "../scene/tags";
import { useStore } from "../store";

/** how long a thought stays up (ms, real time) */
const THOUGHT_MS = 2600;

const S = {
  fill: "none",
  stroke: "#2b3540",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** A glass of water. */
function Glass() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path d="M7 4h10l-1.4 15.2a2 2 0 0 1-2 1.8h-3.2a2 2 0 0 1-2-1.8z" {...S} />
      <path
        d="M7.7 10.5c1.4-.8 2.9-.8 4.3 0s2.9.8 4.3 0l-.7 8.7a2 2 0 0 1-2 1.8h-3.2a2 2 0 0 1-2-1.8z"
        fill="#7cc4f2"
      />
    </svg>
  );
}

/** A suitcase: off to work. */
function Suitcase() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <rect
        x="3"
        y="7.5"
        width="18"
        height="12"
        rx="2"
        fill="#a8744a"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
      <path d="M9 7.5V5.8A1.3 1.3 0 0 1 10.3 4.5h3.4A1.3 1.3 0 0 1 15 5.8v1.7M3 12.5h18" {...S} />
    </svg>
  );
}

/** A fork and a spoon: something to eat. */
function ForkSpoon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path d="M7 3v6a2 2 0 0 0 4 0V3M9 3v18" {...S} />
      <ellipse cx="16.5" cy="7" rx="2.6" ry="4" fill="#c9ced3" stroke="#2b3540" strokeWidth="1.6" />
      <path d="M16.5 11v10" {...S} />
    </svg>
  );
}

/** A moon and a z: sleep. */
function Moon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path
        d="M15 4a8 8 0 1 0 5 13.6A7 7 0 0 1 15 4z"
        fill="#ffd66e"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
      <path d="M17 4h4l-4 4h4" {...S} />
    </svg>
  );
}

/** A TV. */
function Tv() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <rect
        x="3"
        y="5"
        width="18"
        height="12"
        rx="2"
        fill="#5aa0d8"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
      <path d="M8 21h8M12 17v4" {...S} />
    </svg>
  );
}

/** A sofa: a rest. */
function Couch() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" {...S} />
      <path
        d="M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z"
        fill="#5f84b4"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
      <path d="M5 17v2M19 17v2" {...S} />
    </svg>
  );
}

/** An open book. */
function Book() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path
        d="M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5C17 4 14 4.5 12 6z"
        fill="#f4efe6"
        stroke="#2b3540"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 6v14.5" {...S} />
    </svg>
  );
}

/** A drop: the bathroom. */
function Drop() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path
        d="M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z"
        fill="#7cc4f2"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/** A tub with bubbles: a bath. */
function Tub() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <circle cx="9" cy="6" r="1.8" {...S} />
      <circle cx="14" cy="4.5" r="1.3" {...S} />
      <circle cx="15.5" cy="8.5" r="1.6" {...S} />
      <path
        d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z"
        fill="#bfe0ee"
        stroke="#2b3540"
        strokeWidth="1.6"
      />
      <path d="M7 19l-1 2M17 19l1 2" {...S} />
    </svg>
  );
}

/** A shopping bag. */
function Bag() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path
        d="M5 8h14l-1 12H6z"
        fill="#c8a571"
        stroke="#2b3540"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M9 10V7a3 3 0 0 1 6 0v3" {...S} />
    </svg>
  );
}

/** The picture for what they are about to do. */
const THOUGHT: Record<string, () => ReactElement> = {
  cook: ForkSpoon,
  fetchDrink: Glass,
  askDrink: Glass,
  sleep: Moon,
  tv: Tv,
  relax: Couch,
  read: Book,
  toilet: Drop,
  bath: Tub,
  work: Suitcase,
  shop: Bag,
};

interface Seen {
  activity: string | null;
  at: number;
}

function Bubble({ p, seen }: { p: ResidentState; seen: Map<string, Seen> }) {
  const now = performance.now();
  const s = seen.get(p.id);
  if (!s || s.activity !== p.activity) seen.set(p.id, { activity: p.activity, at: now });
  const since = now - (seen.get(p.id)?.at ?? now);
  // asking (on the sofa, waiting for the drink): a speech bubble for as long as they wait
  const asking = p.waitingSince !== null;
  const Icon = asking ? Glass : p.activity && since < THOUGHT_MS ? THOUGHT[p.activity] : undefined;
  const kind = asking ? "speech" : "thought";
  return (
    <div
      className={`res-bubble ${kind}`}
      style={{ display: "none" }}
      data-on={Icon ? "1" : undefined}
      role="img"
      aria-label={
        asking ? `${p.name} asks for a drink` : `${p.name} thinks of ${p.activity ?? "something"}`
      }
      ref={(el) => {
        if (el) residentBubbles.set(p.id, el);
        else residentBubbles.delete(p.id);
      }}
    >
      {Icon && <Icon />}
    </div>
  );
}

export function ResidentBubbles() {
  const { sim, ui } = useStore();
  const seen = useRef(new Map<string, Seen>());
  if (ui.mode !== "live") return null;
  return (
    <div className="robot-tags">
      {sim.residents.map((p) => (
        <Bubble key={p.id} p={p} seen={seen.current} />
      ))}
    </div>
  );
}
