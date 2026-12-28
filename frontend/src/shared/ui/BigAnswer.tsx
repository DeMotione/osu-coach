import type { ReactNode } from "react";

import { cx } from "../../lib/cx";
import { Hint } from "./Hint";

/**
 * A page's answer, first and biggest: a number or a word, the words that finish it, one line under it, and beside it
 * the few numbers behind it (``children``: SideNumber). ``tone`` "bad": a weak spot, its number in red.
 */
export function BigAnswer({ value, words, note, tone, children }: {
  value: ReactNode;
  /** what the number is of ("days until your next goal"), read on after it */
  words?: ReactNode;
  note?: ReactNode;
  tone?: "bad";
  children?: ReactNode;
}) {
  return (
    <div className="answer">
      <div className="answer__main">
        <p className="answer__line">
          <span className={cx("answer__value", tone && `answer__value--${tone}`)}>{value}</span> {words && <span className="answer__words">{words}</span>}
        </p>
        {note && <p className="answer__note">{note}</p>}
      </div>
      {children && <div className="answer__side">{children}</div>}
    </div>
  );
}

/** One of the numbers beside the answer: the number, its name, a word on it. */
export function SideNumber({ value, label, hint, note }: { value: ReactNode; label: ReactNode; hint?: ReactNode; note?: ReactNode }) {
  return (
    <div className="side-number">
      <div className="side-number__value">{value}</div>
      <div className="side-number__label">
        {label}
        {hint && <Hint text={hint} />}
      </div>
      {note && <div className="side-number__note">{note}</div>}
    </div>
  );
}
