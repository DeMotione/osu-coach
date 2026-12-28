/** Values and states: a change, a stat tile, a badge, a meter, an alert, progress, loading. */
import { type ReactNode } from "react";

import { cx } from "../../lib/cx";
import { IconCheck, IconInfo, IconWarn } from "../icons";
import { Hint } from "./Hint";

export function Delta({ value, text, invert = false }: { value: number | null | undefined; text: string; invert?: boolean }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const up = invert ? value < 0 : value > 0;
  const kind = value === 0 ? "flat" : up ? "up" : "down";
  return <span className={`delta delta--${kind}`}>{text}</span>;
}

interface StatProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  note?: ReactNode;
  /** Shown when the value itself is hovered or focused (e.g. which map a star rating comes from). */
  valueHint?: ReactNode;
}

export function Stat({ label, value, hint, note, valueHint }: StatProps) {
  return (
    <div className="stat">
      <div className="stat__label">
        <span>{label}</span>
        {hint && <Hint text={hint} />}
      </div>
      <div className="stat__value">{valueHint ? <Hint text={valueHint}>{value}</Hint> : value}</div>
      {note && <div className="stat__note">{note}</div>}
    </div>
  );
}

/** The few numbers a section starts with, in one line (Stat); ``spread``: over its whole width. */
export function Numbers({ spread = false, children }: { spread?: boolean; children: ReactNode }) {
  return <div className={spread ? "numbers numbers--spread" : "numbers"}>{children}</div>;
}

export function Badge({ tone, children }: { tone: "bad" | "warn" | "good" | "info" | "muted"; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function Meter({ value, color }: { value: number; color: string }) {
  return (
    <div className="meter" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "good" | "warn" | "bad"; children: ReactNode }) {
  const Icon = tone === "good" ? IconCheck : tone === "info" ? IconInfo : IconWarn;
  return (
    <div className={`alert alert--${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <Icon />
      <div className="alert__body">{children}</div>
    </div>
  );
}

export function Progress({ value, text, right }: { value: number | null | undefined; text?: ReactNode; right?: ReactNode }) {
  const known = value !== null && value !== undefined && Number.isFinite(value);
  return (
    <div className="progress">
      <div
        className={known ? "progress__bar" : "progress__bar indeterminate"}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round((value as number) * 100) : undefined}
      >
        <span className="progress__fill" style={{ width: `${known ? (value as number) * 100 : 35}%` }} />
      </div>
      {(text || right) && (
        <div className="progress__text">
          <span>{text}</span>
          {right && <span className="num">{right}</span>}
        </div>
      )}
    </div>
  );
}

/** A loading placeholder as tall as what it stands for (its height in px). */
export function Skeleton({ height, minHeight, className }: { height?: number; minHeight?: number; className?: string }) {
  return <div className={cx("skeleton", className)} style={{ height, minHeight }} />;
}

/** Work going on, next to the words that say what it is. */
export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/**
 * Whether a change took: a line under the control that makes it. ``pending``: being applied (a spinner); ``good``: it
 * is (a tick); ``bad``: it isn't, or can't be (e.g. an invalid value); ``idle``: nothing to say yet but the text.
 */
export function ApplyStatus({ state = "idle", children }: { state?: "idle" | "pending" | "good" | "bad"; children: ReactNode }) {
  return (
    <p className={cx("apply-status", state === "good" && "apply-status--good", state === "bad" && "apply-status--bad")} role="status">
      {state === "pending" && <Spinner />}
      {state === "good" && <IconCheck />}
      {children}
    </p>
  );
}
