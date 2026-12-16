/**
 * Map Pool Practice's pink route (map-pool-practice/SPEC.md, view 6, "The pink route"): thin lines that show the
 * learning order. One leaves the Map to Train box, swings down through the space under it and splits below the pool's
 * column into the two steps of Learning Fundamentals; from under the two steps two lines join into Similar Maps.
 *
 * Drawn over the page (``.pool-view``) from where the boxes really are, so it follows the layout: the window resized,
 * the menu opened or closed, maps added or removed, another map trained, a list paged. Every part is one cubic curve
 * that leaves and arrives vertically (the spec's formula). Decoration only: hidden from screen readers, it never takes
 * a click or a drag, and it is drawn only when the two steps stand side by side.
 *
 * The focus band: around the middle of the window (half its height), the route is sharp, in the full pink, with a
 * slow flow along it; outside it, it fades and blurs into the background. The band stays in the window's middle, so
 * scrolling brings the next part of the route into focus (no flow with reduced motion).
 */
import { useEffect, useId, useRef, useState, type RefObject } from "react";

interface Point {
  x: number;
  y: number;
}

interface Route {
  width: number;
  height: number;
  paths: string[];
  arrows: Point[];
}

const ARROW = 9; // px from an arrow's tip back to where its line ends
const MIN_DROP = 48; // px a line falls at least before it splits (a pool shorter than the Map to Train box)
const FOCUS = 0.5; // the focus band: this share of the window's height, around its middle
const FADE = 0.15; // ... and this share of it above and below, where the route fades into the background

/** One part of the route: ``M x0 y0 C x0 (y0 + a·h), x1 (y0 + b·h), x1 y1`` (h: its height), so it leaves and arrives
 * vertically; the spec's 0.62 / 0.38 (0.6 / 0.4 for the long line before the split). */
function curve(from: Point, to: Point, a = 0.62, b = 0.38): string {
  const h = to.y - from.y;
  const n = (v: number) => Math.round(v * 10) / 10;
  return `M${n(from.x)} ${n(from.y)} C${n(from.x)} ${n(from.y + a * h)}, ${n(to.x)} ${n(from.y + b * h)}, ${n(to.x)} ${n(to.y)}`;
}

/** The route from where the boxes are inside ``view`` (null: not drawn: no results, or the steps one under the other). */
function measure(view: HTMLElement): Route | null {
  const box = view.getBoundingClientRect();
  const rect = (selector: string) => view.querySelector(selector)?.getBoundingClientRect() ?? null;
  const train = rect(".pool-train__card");
  const right = rect(".pool-columns > .pool-train");
  const left = rect(".pool-columns > .pool-config");
  const fundamentals = rect(".pool-train__fundamentals");
  const similar = rect(".pool-train__similar");
  const steps = [...view.querySelectorAll(".pool-train__steps .pool-train__table")].map((e) => e.getBoundingClientRect());
  if (!train || !right || !left || !fundamentals || !similar || steps.length !== 2) return null;
  if (Math.abs(steps[0].top - steps[1].top) > 2) return null; // one under the other: no room for the route
  const at = (x: number, y: number): Point => ({ x: x - box.left, y: y - box.top });
  const middle = (r: DOMRect) => r.left + r.width / 2;

  const start = at(middle(train), train.bottom);
  const top = fundamentals.top - ARROW;
  const splitY = Math.min(Math.max(left.bottom, train.bottom + MIN_DROP), top - MIN_DROP);
  const split = at(right.left + 0.12 * right.width, splitY);
  const arms = steps.map((s) => at(middle(s), top));
  const join = at(middle(similar), similar.top - ARROW);
  const below = steps.map((s) => at(middle(s), fundamentals.bottom));
  return {
    width: box.width,
    height: box.height,
    paths: [
      curve(start, split, 0.6, 0.4),
      ...arms.map((arm) => curve(split, arm)),
      ...below.map((from) => curve(from, join)),
    ],
    arrows: [...arms, join].map((p) => ({ x: p.x, y: p.y + ARROW })),
  };
}

/** A small arrow tip pointing down, its tip at ``p``; drawn with a round stroke, so its corners are soft. */
const arrowPath = (p: Point) => `M${p.x - 5.5} ${p.y - 7.5} L${p.x + 5.5} ${p.y - 7.5} L${p.x} ${p.y - 1.5} Z`;

export function MapPoolRoute({ viewRef }: { viewRef: RefObject<HTMLElement | null> }) {
  const id = useId().replace(/:/g, "");
  const [route, setRoute] = useState<Route | null>(null);
  const [focus, setFocus] = useState<{ start: number; end: number } | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const update = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        setRoute(measure(view));
        // the focus band in the view's coordinates: the window's middle half, wherever the page is scrolled
        const top = view.getBoundingClientRect().top;
        const middle = window.innerHeight / 2 - top;
        setFocus({ start: middle - (FOCUS / 2) * window.innerHeight, end: middle + (FOCUS / 2) * window.innerHeight });
      });
    };
    const sizes = new ResizeObserver(update);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(view);
      view.querySelectorAll(".pool-columns > *, .pool-train__card, .pool-suggestions, .pool-train__fundamentals, .pool-train__similar, .pool-train__table").forEach((e) => sizes.observe(e));
    };
    // boxes come and go (results, a list paged): watch the new ones too
    const changes = new MutationObserver(() => {
      watch();
      update();
    });
    changes.observe(view, { childList: true, subtree: true });
    watch();
    update();
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame.current);
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
    };
  }, [viewRef]);

  if (!route) return null;
  const fade = FADE * window.innerHeight;
  const band = focus ?? { start: 0, end: route.height };
  const from = band.start - fade;
  const to = band.end + fade;
  const stop = (y: number) => Math.min(1, Math.max(0, (y - from) / (to - from)));
  const lines = (className: string) => (
    <g className={className}>
      {route.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  );
  const arrows = (
    <g className="pool-route__arrows">
      {route.arrows.map((p) => (
        <path key={`${p.x}:${p.y}`} d={arrowPath(p)} />
      ))}
    </g>
  );
  return (
    <svg className="pool-route" width={route.width} height={route.height} viewBox={`0 0 ${route.width} ${route.height}`} aria-hidden="true" focusable="false">
      <defs>
        {/* the focus band: opaque in the window's middle, fading out above and below it */}
        <linearGradient id={`${id}-band`} gradientUnits="userSpaceOnUse" x1="0" y1={from} x2="0" y2={to}>
          <stop offset={0} stopColor="#000" />
          <stop offset={stop(band.start)} stopColor="#fff" />
          <stop offset={stop(band.end)} stopColor="#fff" />
          <stop offset={1} stopColor="#000" />
        </linearGradient>
        <mask id={`${id}-near`} maskUnits="userSpaceOnUse" x="0" y="0" width={route.width} height={route.height}>
          <rect x="0" y="0" width={route.width} height={route.height} fill={`url(#${id}-band)`} />
        </mask>
        <filter id={`${id}-soft`} x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>

      </defs>
      {/* outside the focus band: faint and soft, part of the background */}
      <g className="pool-route__far" filter={`url(#${id}-soft)`}>
        {lines("pool-route__lines")}
        {arrows}
      </g>
      {/* in the focus band: sharp, in the full pink, with a slow flow along the learning order */}
      <g className="pool-route__near" mask={`url(#${id}-near)`}>
        {lines("pool-route__lines")}
        {/* the flow: three highlights of the line's own width, long and faint to short and bright, laid one over
            another, so each fades in and out along the line instead of starting and ending sharp */}
        {lines("pool-route__flow pool-route__flow--wide")}
        {lines("pool-route__flow pool-route__flow--mid")}
        {lines("pool-route__flow pool-route__flow--core")}
        {arrows}
      </g>
    </svg>
  );
}
