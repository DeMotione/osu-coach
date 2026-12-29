import { useRef } from "react";

/** A popover shown beside ``target`` while it is pointed at or focused: in the top layer, so no scroll area or dialog
 * clips it, above the target, or below when there is no room. The bubble is a ``popover="manual"`` element. */
export function useBubble<T extends HTMLElement>() {
  const target = useRef<T>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const show = () => {
    const b = bubble.current;
    const r = target.current?.getBoundingClientRect();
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
  return { target, bubble, show, hide };
}
