import type { ReactNode } from "react";

import { cx } from "../../lib/cx";

/** The ground a chart or a drawing (the tablet, the playfield, clicks) stands on, the same for all of them (#216): the
 * triangles are just visible through it. ``legend`` and what the chart says (Verdict) stand under it, on the background. */
export function ChartPanel({ legend, className, children }: {
  legend?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="chart-block">
      <div className={cx("chart-panel", className)}>{children}</div>
      {legend}
    </div>
  );
}

export type LegendColor = "accent" | "good" | "below" | "bad" | "warn" | "usual";

export interface LegendItem {
  label: ReactNode;
  color: LegendColor | "text";
  /** a line in the chart (an average, a level) instead of bars or dots */
  line?: "dashed" | "solid";
  /** dots in the chart (clicks), not bars */
  dot?: boolean;
}

/** What the colours and lines of a chart mean, in words, in a row under it. */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="legend">
      {items.map((item, i) => (
        <li key={i} className="legend__item">
          <span className={cx("legend__key", `legend__key--${item.color}`, item.line && `legend__key--${item.line}`, item.dot && "legend__key--dot")} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
