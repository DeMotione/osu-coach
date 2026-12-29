/** A "?" with its explanation, the help of every title and field. */
import type { ReactNode } from "react";

import { IconHelp } from "../icons";
import { useBubble } from "./useBubble";

// ------------------------------------------------------------------ values
/** A "?" with its explanation in a popover: the top layer, so no scroll area or dialog clips it. It opens above the icon, or below when there is no room.
 * With ``children`` those are the hover target instead of the "?" (e.g. a value that explains itself on hover). */
export function Hint({ text, children }: { text: ReactNode; children?: ReactNode }) {
  const { target: icon, bubble, show, hide } = useBubble<HTMLSpanElement>();
  return (
    <span
      ref={icon}
      className={children ? "hint hint--inline" : "hint"}
      tabIndex={0}
      role="note"
      aria-label={!children && typeof text === "string" ? text : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children ?? <IconHelp />}
      <span ref={bubble} className="hint__bubble" popover="manual">{text}</span>
    </span>
  );
}
