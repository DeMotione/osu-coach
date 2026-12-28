import type { ReactNode } from "react";

import { cx } from "../../lib/cx";

/** The ground a chart stands on, the triangles just visible through it. ``dark``: a solid one, for a drawing (the
 * tablet, the playfield, clicks). ``legend`` and what the chart says (Verdict) stand under it, on the background. */
export function ChartPanel({ dark = false, legend, className, children }: {
  dark?: boolean;
  legend?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="chart-block">
      <div className={cx("chart-panel", dark && "chart-panel--dark", className)}>{children}</div>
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
