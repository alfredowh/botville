// One indicator style for what runs on the selected G1 (live physics, you driving it): a small
// pill at the left side that opens into a panel. The toggle comes first in both, so it stays
// where it was clicked; the dot and the title follow, then the indicator's own buttons.
import type { ReactNode } from "react";

interface Props {
  open: boolean;
  onToggle: () => void;
  /** the dot's state: live (red, pulsing), drive, idle, rec, ok, bad */
  dot: string;
  title: ReactNode;
  /** what the toggle opens, for its label ("the live physics panel") */
  what: string;
  children?: ReactNode;
}

function Head({ open, onToggle, dot, title, what, children }: Props) {
  return (
    <>
      <button
        type="button"
        className="icon-btn side-toggle"
        aria-label={open ? `Minimize ${what}` : `Show ${what}`}
        title={open ? "Minimize" : `Show ${what}`}
        onClick={onToggle}
      >
        {open ? "▴" : "▾"}
      </button>
      <span className={`live-dot ${dot}`} />
      <b>{title}</b>
      {children}
    </>
  );
}

/** Minimized: the pill at the side. */
export function SidePill(props: Omit<Props, "open">) {
  return (
    <div className="side-pill panel">
      <Head {...props} open={false} />
    </div>
  );
}

/** Open: the panel's first line, the same as the pill. */
export function SideHead(props: Omit<Props, "open">) {
  return (
    <div className="side-head">
      <Head {...props} open />
    </div>
  );
}
