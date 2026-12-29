import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

/** How two cards side by side are resized: ``label``: what the line between them does, for a screen reader;
 * ``remember``: where the browser keeps where it was left. */
export interface Resize {
  label: string;
  remember: string;
}

/** The left card's part of the width: at least and at most, in the middle, and one press of an arrow key. */
const MIN = 0.2;
const MAX = 0.8;
const MIDDLE = 0.5;
const STEP = 0.02;
const NARROWEST = 320; // px: neither card is made narrower (.split-row's columns in Split.css)

const within = (v: number, min = MIN, max = MAX) => Math.min(max, Math.max(min, v));

function saved(key: string): number {
  try {
    const v = Number(localStorage.getItem(key) ?? "");
    return v > 0 ? within(v) : MIDDLE;
  } catch {
    return MIDDLE; // no storage (private window)
  }
}

/** The two cards of a Row (``children``: the Row) with a line between them: dragged left or right, it makes one card
 * larger and the other smaller, and nothing else on the page (#212). The arrow keys move it too, a double click puts it
 * back in the middle, and it is found where it was left. In one column (a narrow window) there is no line. */
export function Split({ label, remember, children }: Resize & { children: ReactNode }) {
  const [at, setAt] = useState(() => saved(remember));
  const box = useRef<HTMLDivElement>(null);
  const grip = useRef(0); // from the line's middle to where it was taken hold of, in px

  useEffect(() => {
    try {
      if (at === MIDDLE) localStorage.removeItem(remember);
      else localStorage.setItem(remember, at.toFixed(4));
    } catch {
      /* not remembered */
    }
  }, [at, remember]);

  /** How far the line goes at the width the cards have now, so it never runs ahead of them. */
  const move = useCallback((to: number) => {
    const width = box.current?.clientWidth ?? 0;
    const least = width > 0 ? Math.min(MIDDLE, Math.max(MIN, NARROWEST / width)) : MIN;
    setAt(within(to, least, 1 - least));
  }, []);

  const middle = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return r.left + r.width / 2;
  };
  const drag = (e: PointerEvent<HTMLElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !e.currentTarget.hasPointerCapture?.(e.pointerId)) return;
    const gap = e.currentTarget.offsetWidth;
    move((e.clientX - grip.current - r.left - gap / 2) / (r.width - gap));
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - STEP, ArrowRight: at + STEP, Home: 0, End: 1, Enter: MIDDLE }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation(); // the page's own keys (the replay's) stay out of it
    move(to);
  };

  const left = Math.round(at * 100);
  return (
    <div className="split-row" ref={box} style={{ "--left": `${at * 100}fr`, "--right": `${(1 - at) * 100}fr` } as CSSProperties}>
      {children}
      <div
        className="split-row__line"
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-valuemin={MIN * 100}
        aria-valuemax={MAX * 100}
        aria-valuenow={left}
        aria-valuetext={`Left ${left}%, right ${100 - left}%`}
        title="Drag to resize. Double-click to make both the same size."
        tabIndex={0}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          grip.current = e.clientX - middle(e);
        }}
        onPointerMove={drag}
        onDoubleClick={() => move(MIDDLE)}
        onKeyDown={onKey}
      />
    </div>
  );
}
