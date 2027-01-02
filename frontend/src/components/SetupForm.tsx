/* eslint-disable react-refresh/only-export-components -- the form and the shape it saves in belong together */
/** The player's setup as a form: shared by Gear and the first-start setup guide, so both ask the same. */
import { type ReactNode, useId, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { cx } from "../lib/cx";
import { keyProblems, rtOn, savableKeys } from "../lib/keyDepth";
import { size, TABLETS, tabletOf } from "../lib/tablet";
import { Field, Hint, Input, Segmented, Select, Switch } from "../shared";

export type Setup = Schemas["SetupModel"];
export type SetupPatch = Partial<Setup>;

/** A number of the setup. Only a number that can be saved is passed on (nothing: null); what is half typed or out of
 * range stays in the field and says so, and the value from before stays saved. ``least``: the smallest number a device can
 * have, when the arrows' steps count from another (``min``). ``off``: faded, its value kept; ``clash``: it can't go with
 * another setting. */
function NumberField({ label, value, onChange, step, min, max, least = min, whole = false, hint, placeholder = "unknown", off = false, clash = false }: {
  label: string;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  step: number;
  min: number;
  max: number;
  least?: number;
  whole?: boolean;
  hint?: string;
  placeholder?: string;
  off?: boolean;
  clash?: boolean;
}) {
  const problem = useId();
  const [draft, setDraft] = useState<string | null>(null); // what is being typed
  const [wrong, setWrong] = useState(false);
  const before = useRef(value); // the value from before the typing began
  const type = (el: HTMLInputElement) => {
    const n = Number(el.value);
    const bad = el.validity.badInput || (el.value !== "" && (n < least || n > max || (whole && !Number.isInteger(n))));
    if (draft === null) before.current = value;
    setDraft(el.value);
    setWrong(bad);
    if (!bad) onChange(el.value === "" ? null : n);
    else if (value !== before.current) onChange(before.current ?? null); // the "9" of "9000" was a number, but not meant
  };
  const bad = wrong && !off;
  return (
    <div className={cx("setup-form__field", off && "setup-form__off")}>
      <Field label={label} hint={hint}>
        <Input
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          placeholder={placeholder}
          disabled={off}
          aria-invalid={bad || (clash && !off) || undefined}
          aria-describedby={bad ? problem : undefined}
          value={draft ?? value ?? ""}
          onChange={(e) => type(e.target)}
          onBlur={() => !wrong && setDraft(null)}
        />
      </Field>
      {bad && (
        <p className="setup-form__problem" id={problem}>
          Not saved: {least} to {max}
        </p>
      )}
    </div>
  );
}

/** A choice under its name. Not a Field: its label would press the first option when the name is clicked. */
function ChoiceField({ label, hint, wide = false, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cx("field", wide && "span-2")}>
      <span className="field__label">
        {label}
        {hint && <Hint text={hint} />}
      </span>
      {children}
    </div>
  );
}

/** The bounds only matter with rapid trigger on and without Full Stroke (which ignores them). */
const bounded = (s: Setup) => rtOn(s) && !s.sayo_full_stroke;

/** Label, setting, kind, hint, and when it matters (faded otherwise; its value stays saved). */
const SAYO: [string, keyof Setup, "mm" | "toggle", string, ((s: Setup) => boolean)?][] = [
  ["Stroke", "sayo_stroke_mm", "mm", "How far the key goes down in total."],
  ["Trigger", "sayo_trigger_mm", "mm", "How deep you press before the key clicks."],
  ["Release", "sayo_release_mm", "mm", "The depth where the key lets go on its way up."],
  ["RT Mode", "sayo_rt", "toggle", "Rapid trigger. The key clicks and lets go when it changes direction, not at a fixed depth."],
  ["RT Trigger", "sayo_rt_trigger_mm", "mm", "How far down the key moves to click again.", rtOn],
  ["RT Release", "sayo_rt_release_mm", "mm", "How far up the key moves to let go.", rtOn],
  ["Full Stroke", "sayo_full_stroke", "toggle", "Rapid trigger works over the whole key, so the bounds are not used."],
  ["RT Upper Bound", "sayo_rt_upper_mm", "mm", "Rapid trigger starts at this depth, measured from the top of the key.", bounded],
  ["RT Lower Bound", "sayo_rt_lower_mm", "mm", "Rapid trigger stops at this depth, measured from the top of the key. It must be deeper than RT Upper Bound.", bounded],
];

/** The smallest a SayoDevice value can be: a key that goes nowhere or clicks by itself is none (#213). */
const LEAST: Partial<Record<keyof Setup, number>> = {
  sayo_stroke_mm: 0.5, sayo_trigger_mm: 0.01, sayo_rt_trigger_mm: 0.01, sayo_rt_release_mm: 0.01, sayo_rt_lower_mm: 0.01,
};

/** Which tablet: one we know the size of, or another typed in (the drawings show the area on it, #199). */
export function TabletField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const known = tabletOf(s.tablet_w_mm, s.tablet_h_mm);
  const [other, setOther] = useState(false);
  // "Other size" picked stays picked while its sizes are typed, even when they match a tablet on the list
  const choice = other ? "other" : known ? known.key : s.tablet_w_mm || s.tablet_h_mm ? "other" : "";
  const pick = (key: string) => {
    const t = TABLETS.find((x) => x.key === key);
    setOther(key === "other");
    if (t) onChange({ tablet_w_mm: t.w, tablet_h_mm: t.h });
    else if (key === "") onChange({ tablet_w_mm: null, tablet_h_mm: null });
  };
  return (
    <div className="span-2">
      <Field label="Tablet" hint="Pick your tablet to see your area on its real size.">
        <Select value={choice} onChange={(e) => pick(e.target.value)}>
          <option value="">Not set</option>
          {TABLETS.map((t) => (
            // the size helps to pick; picked, the model alone fits the field
            <option key={t.key} value={t.key} label={t.name.replaceAll("/ CTL-", "/ ")}>
              {t.name} ({size(t.w, t.h)} mm)
            </option>
          ))}
          <option value="other">Other size</option>
        </Select>
      </Field>
      {choice === "other" && (
        <div className="setup-form__size">
          <NumberField label="Tablet width (mm)" value={s.tablet_w_mm} onChange={(v) => onChange({ tablet_w_mm: v })} step={0.1} min={10} max={600} />
          <NumberField label="Tablet height (mm)" value={s.tablet_h_mm} onChange={(v) => onChange({ tablet_h_mm: v })} step={0.1} min={10} max={600} />
        </div>
      )}
    </div>
  );
}

/** Whose area counts: osu!lazer can read a tablet itself, stable needs a driver. */
function DriverField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const lazer = s.client === "lazer";
  return (
    <div className="setup-form__driver">
      <Field label="Driver" hint="The tablet driver your area is set in. osu! coach reads it there when it checks your devices. Automatic: OpenTabletDriver while it runs, else osu!lazer's own tablet settings.">
        <Select value={lazer ? (s.tablet_driver ?? "") : "otd"} disabled={!lazer} onChange={(e) => onChange({ tablet_driver: (e.target.value || null) as Setup["tablet_driver"] })}>
          {lazer && <option value="">Automatic</option>}
          <option value="otd">OpenTabletDriver</option>
          {lazer && <option value="lazer">osu!lazer</option>}
        </Select>
      </Field>
    </div>
  );
}

function HandField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const label = s.device === "tablet" ? "Pen hand" : "Mouse hand";
  return (
    <ChoiceField label={label} wide>
      <Segmented label={label} value={s.handedness} onChange={(v) => onChange({ handedness: v })} options={[{ value: "right", label: "Right" }, { value: "left", label: "Left" }]} />
    </ChoiceField>
  );
}

/** The aim device's settings: hand, screen, and the tablet and its area, or the mouse's DPI and sensitivity. */
export function AimDetails({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const num = (k: keyof Setup) => (v: number | null) => onChange({ [k]: v });
  return (
    <div className="setup-form">
      <div className="form-grid">
        {s.device === "tablet" ? (
          <>
            <TabletField value={s} onChange={onChange} />
            <HandField value={s} onChange={onChange} />
            <NumberField label="Area width (mm)" value={s.area_w_mm} onChange={num("area_w_mm")} step={1} min={1} max={500} />
            <NumberField label="Area height (mm)" value={s.area_h_mm} onChange={num("area_h_mm")} step={1} min={1} max={500} />
            <NumberField label="Area X (mm)" value={s.area_x_mm} onChange={num("area_x_mm")} step={0.1} min={0} max={500} hint="The middle of your area, from the left edge of the tablet, as your tablet driver shows it." />
            <NumberField label="Area Y (mm)" value={s.area_y_mm} onChange={num("area_y_mm")} step={0.1} min={0} max={500} hint="The middle of your area, from the top edge of the tablet, as your tablet driver shows it." />
            <NumberField label="Area rotation (°)" value={s.area_rotation} onChange={num("area_rotation")} step={90} min={0} max={360} placeholder="0" hint="How far your area is turned in your tablet driver: 90 or 270 with the tablet on its side." />
            <DriverField value={s} onChange={onChange} />
          </>
        ) : (
          <>
            <NumberField label="Mouse DPI" value={s.mouse_dpi} onChange={num("mouse_dpi")} step={50} min={50} max={50000} whole />
            <NumberField label="osu! sensitivity" value={s.ingame_sens} onChange={num("ingame_sens")} step={0.05} min={0.1} max={10} placeholder="1.0" />
            <HandField value={s} onChange={onChange} />
          </>
        )}
        <NumberField label="Screen width (px)" value={s.screen_w_px} onChange={(v) => onChange({ screen_w_px: v ?? 1920 })} step={1} min={640} max={7680} whole placeholder="1920" />
        <NumberField label="Screen height (px)" value={s.screen_h_px} onChange={(v) => onChange({ screen_h_px: v ?? 1080 })} step={1} min={480} max={4320} whole placeholder="1080" />
      </div>
    </div>
  );
}

/** The keys' settings: a rapid-trigger keyboard's, or a SayoDevice's (an ordinary keyboard has none). */
export function KeyDetails({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const num = (k: keyof Setup) => (v: number | null) => onChange({ [k]: v });
  if (s.keyboard === "rapid_trigger")
    return (
      <div className="setup-form">
        <div className="form-grid form-grid--2">
          <NumberField label="Actuation point (mm)" value={s.actuation_mm} onChange={num("actuation_mm")} step={0.05} min={0} least={0.01} max={4} />
          <NumberField
            label="Rapid-trigger sensitivity (mm)"
            value={s.rt_release_mm}
            onChange={(v) => onChange({ rt_press_mm: v, rt_release_mm: v })}
            step={0.05}
            min={0}
            least={0.01}
            max={2}
          />
        </div>
      </div>
    );
  if (s.keyboard === "sayo") {
    const problems = keyProblems(s);
    const clash = new Set(problems.flatMap((p) => p.about));
    return (
      <div className="setup-form">
        <div className="form-grid form-grid--3">
          {SAYO.map(([label, key, kind, hint, matters]) =>
            kind === "toggle" ? (
              // the "?" beside the switch, not in it: pressing it must not switch
              <div key={key} className="setup-form__switch">
                <Switch label={label} checked={key === "sayo_rt" ? rtOn(s) : !!s[key]} onChange={(v) => onChange({ [key]: v })} />
                <Hint text={hint} />
              </div>
            ) : (
              <NumberField key={key} label={`${label} (mm)`} hint={hint} value={s[key] as number | null} onChange={num(key)} step={0.05} min={0} least={LEAST[key]} max={6}
                off={!!matters && !matters(s)} clash={clash.has(key)} />
            ),
          )}
        </div>
        {/* what can't be right stands under the fields it is about, which are marked */}
        <div role="status">
          {problems.length > 0 && <p className="setup-form__clash">Not saved. {problems.map((p) => p.text).join(" ")}</p>}
        </div>
      </div>
    );
  }
  return null;
}

/** Where a SayoDevice's values are found. */
export function KeyNote({ value: s }: { value: Setup }) {
  if (s.keyboard !== "sayo") return null;
  return <p className="setup-form__note">The values from the SayoDevice configurator, at sayodevice.com under Key stroke. Leave empty what you don't know.</p>;
}

/** The osu! client the plays come from: stable and lazer record the keys differently. */
export function ClientField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  return (
    <div className="setup-form">
      <ChoiceField label="osu! client" hint="The osu! you play. Tips name the settings of that client.">
        <Segmented label="osu! client" value={s.client} onChange={(v) => onChange({ client: v })} options={[{ value: "stable", label: "stable" }, { value: "lazer", label: "lazer" }]} />
      </ChoiceField>
    </div>
  );
}

/** Everything after the aim device and the keys, for the setup guide: the aim's settings, then the keys'. */
export function SetupDetails({ value, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  return (
    <div className="setup-details">
      <AimDetails value={value} onChange={onChange} />
      <KeyDetails value={value} onChange={onChange} />
      <KeyNote value={value} />
    </div>
  );
}

/** The setup as it is saved: rapid trigger counts as on for a SayoDevice until it is switched off. Key settings that can't
 * work together stay as they were ``saved``. */
export function setupToSave(typed: Setup, saved: Setup): Schemas["SetupUpdate"] {
  const s = savableKeys(typed, saved);
  return s === typed && s.keyboard === "sayo" ? { ...s, sayo_rt: rtOn(s) } : s;
}
