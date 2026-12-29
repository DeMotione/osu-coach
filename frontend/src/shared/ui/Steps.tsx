import type { ReactNode } from "react";

import { cx } from "../../lib/cx";

/** osu!'s follow points: small white bars that light up in order, from one hit circle to the next. Decoration. */
export function Trail({ down = false }: { down?: boolean }) {
  // down: more than any step is tall, cut off at its end; across: spread over the space there is
  return (
    <span className={cx("trail", down && "trail--down")} aria-hidden="true">
      {Array.from({ length: down ? 64 : 9 }, (_, i) => <i key={i} />)}
    </span>
  );
}

/** A hit circle with a step's number (or "?", "+") in it. */
export function StepCircle({ children }: { children: ReactNode }) {
  return <span className="step__circle">{children}</span>;
}

/** Steps one after the other, each a numbered hit circle with its section beside it, and a trail to the next. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="steps">{children}</ol>;
}

/** One step of Steps; ``last``: no trail leads on from it. */
export function Step({ n, last = false, children }: { n: ReactNode; last?: boolean; children: ReactNode }) {
  return (
    <li className="step">
      <div className="step__mark">
        <StepCircle>{n}</StepCircle>
        {!last && <Trail down />}
      </div>
      <div className="step__content">{children}</div>
    </li>
  );
}
