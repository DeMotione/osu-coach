/** A "?" with its explanation, the help of every title and field. */
import { useRef, type ReactNode } from "react";

import { IconHelp } from "../icons";

// ------------------------------------------------------------------ values
/** A "?" with its explanation in a popover: the top layer, so no scroll area or dialog clips it. It opens above the icon, or below when there is no room.
 * With ``children`` those are the hover target instead of the "?" (e.g. a value that explains itself on hover). */
export function Hint({ text, children }: { text: ReactNode; children?: ReactNode }) {
  const icon = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const show = () => {
    const b = bubble.current;
    const r = icon.current?.getBoundingClientRect();
    if (!b || !r || typeof b.showPopover !== "function") return;
    if (!b.matches(":popover-open")) b.showPopover();
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8;
    b.style.top = `${top}px`;
    b.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
  };
  const hide = () => {
    const b = bubble.current;
    if (b?.matches(":popover-open")) b.hidePopover();
  };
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
