import { useState, type ReactNode } from "react";

import type { Schemas } from "../api/client";
import { usePatchSettings, useSettings } from "../api/queries";
import { stars } from "../lib/format";
import { ApplyStatus, Button, Input, Switch } from "../shared";

/** A level to one decimal, as it is set by hand. */
const tenth = (v: number) => Math.round(v * 10) / 10;

/** The level set by hand (#30): only Comfort Score offers it, Star Levels needs none. */
export function LevelByHand({ level: lv }: { level: Schemas["LevelInfo"] }) {
  const settings = useSettings();
  const patch = usePatchSettings();
  const applied = settings.data?.level_override ?? null; // null = the detected level
  const detected = tenth(lv.detected ?? lv.stars ?? 4);
  // the switch and the typed level are only what the player is editing; nothing changes until Apply
  const [byHandInput, setByHand] = useState<boolean | null>(null);
  const [draftInput, setDraft] = useState<string | null>(null);
  const [done, setDone] = useState<number | "detected" | null>(null); // what the last change applied
  const byHand = byHandInput ?? applied !== null;
  const draft = draftInput ?? (applied ?? detected).toFixed(1);
  const n = Number(draft);
  const value = draft.trim() !== "" && Number.isFinite(n) && n >= 1 && n <= 12 ? tenth(n) : null;
  const changed = value !== null && value !== applied;

  const apply = (level: number | null) => {
    setDone(null);
    patch.mutate({ level_override: level }, { onSuccess: () => setDone(level ?? "detected") });
  };

  const target = patch.variables?.level_override;
  let status: ReactNode = null;
  let state: "idle" | "pending" | "good" | "bad" = "idle";
  if (patch.isPending) {
    state = "pending";
    status = `Recalculating your numbers with ${target === null || target === undefined ? "the detected level" : stars(target, 1)}…`;
  } else if (patch.isError) {
    state = "bad";
    status = patch.error.message;
  } else if (byHand && value === null) {
    state = "bad";
    status = "Enter a level from 1 to 12★.";
  } else if (byHand && changed) status = "Not applied yet: press Apply.";
  else if (done !== null) {
    state = changed ? "idle" : "good";
    status =
      done === "detected"
        ? `Back to the detected level: every number on this page uses ${stars(lv.stars, 1)} again.`
        : `Applied: every number on this page now uses ${stars(done, 1)}.`;
  }
  return (
    <div className="level-by-hand">
      <p className="level-by-hand__now">Your level: {stars(lv.stars)}</p>
      {lv.override && <p>Set by you. The numbers on this page use it instead of the detected one.</p>}
      <div className="controls">
        <Switch
          checked={byHand}
          disabled={patch.isPending}
          label="Set my level by hand"
          hint="If the detected level is off (e.g. you only played easy maps lately). Type a level and press Apply: every number is recalculated with it."
          onChange={(on) => {
            setByHand(on);
            setDraft(null);
            setDone(null);
            if (!on && applied !== null) apply(null);
          }}
        />
        {byHand ? (
          <form
            className="apply-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (changed && !patch.isPending) apply(value);
            }}
          >
            <Input
              aria-label="My level (★)"
              aria-invalid={value === null}
              type="number"
              min={1}
              max={12}
              step={0.1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setDone(null);
              }}
            />
            <Button type="submit" variant="white" disabled={!changed || patch.isPending}>
              Apply
            </Button>
          </form>
        ) : (
          lv.detected !== null && <span className="muted small">Detected: {stars(lv.detected)}</span>
        )}
      </div>
      <ApplyStatus state={state}>{status}</ApplyStatus>
    </div>
  );
}
