import type { ReactNode } from "react";

import type { Schemas } from "../api/client";
import { MAX_RATE, MIN_RATE, MOD_PARTS, modsText, toggleMods, validRate } from "../lib/playGoals";
import { Field, Input, Toggle } from "../shared";
import { ModsIcons } from "./ModsIcons";

type Mods = NonNullable<Schemas["PlayGoalRequest"]["mods"]>;

/** Toggle buttons that build one mod combination; with allowNone, no button on means NM. With ``onRate``, DT has a
 * speed (lazer's custom speeds; empty: DT's own 1.50×), which goes when DT does. */
export function ModPicker({ label, value, onChange, allowNone = false, rate, onRate, action }: {
  label: string;
  value: Mods;
  onChange: (value: Mods) => void;
  allowNone?: boolean;
  rate?: number | null;
  onRate?: (rate: number | null) => void;
  /** a button acting on the combination built (Farm PP's Add), at the end of the mods' row, at their height (#169) */
  action?: ReactNode;
}) {
  return (
    <>
      <div className="field">
        <span className="field__label">{label}</span>
        <div className="modpicker" role="group" aria-label={label} title={value === "NM" ? "No mods" : modsText(value, rate)}>
          {MOD_PARTS.map((p) => {
            const blocked = "blocked" in p ? p.blocked : undefined;
            return (
              <span key={p.value} title={blocked ?? p.label}>
                <Toggle className="modpicker__chip" disabled={!!blocked} pressed={value.includes(p.value)} aria-label={p.value}
                  onClick={() => {
                    const next = toggleMods(value, p.value, !value.includes(p.value), allowNone);
                    onChange(next);
                    if (onRate && rate != null && !next.includes("DT")) onRate(null);
                  }}>
                  {blocked ? p.value : <ModsIcons mods={p.value} />}
                </Toggle>
              </span>
            );
          })}
          {action}
        </div>
      </div>
      {onRate && value.includes("DT") && (
        <div className="modpicker__speed">
          <Field label="Speed">
            <Input type="number" inputMode="decimal" step={0.01} min={MIN_RATE} max={MAX_RATE} placeholder="1.5" aria-invalid={!validRate(value, rate) || undefined}
              value={rate ?? ""} onChange={(e) => onRate(e.target.value === "" ? null : Number(e.target.value))} />
          </Field>
        </div>
      )}
    </>
  );
}
