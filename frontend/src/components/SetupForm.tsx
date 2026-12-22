/* eslint-disable react-refresh/only-export-components -- the form and the shape it saves in belong together */
/** The player's setup as a form: shared by Setup Settings and the first-start setup guide, so both ask the same. */
import { useState } from "react";

import type { Schemas } from "../api/client";
import { size, TABLETS, tabletOf } from "../lib/tablet";
import { Field, Input, Segmented, Select, Switch } from "../shared";

export type Setup = Schemas["SetupModel"];
export type SetupPatch = Partial<Setup>;

function NumberField({ label, value, onChange, step, min, max, hint, placeholder = "unknown" }: {
  label: string;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  step: number;
  min: number;
  max: number;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      />
    </Field>
  );
}

/** Rapid trigger counts as on for a SayoDevice until it is switched off. */
const rtOn = (s: Setup) => s.sayo_rt ?? true;
/** The bounds only matter with rapid trigger on and without Full Stroke (which ignores them). */
const bounded = (s: Setup) => rtOn(s) && !s.sayo_full_stroke;

/** Label, setting, kind, hint, and when it matters (hidden otherwise; its value stays saved). */
const SAYO: [string, keyof Setup, "mm" | "toggle", string, ((s: Setup) => boolean)?][][] = [
  [
    ["Stroke", "sayo_stroke_mm", "mm", "Full travel of your switches (4.0 mm for most magnetic switches)."],
    ["Trigger", "sayo_trigger_mm", "mm", "Fixed press depth (actuation point)."],
    ["Release", "sayo_release_mm", "mm", "Fixed reset depth — must be above (smaller than) Trigger."],
  ],
  [
    ["RT Mode", "sayo_rt", "toggle", "Rapid trigger on/off."],
    ["RT Trigger", "sayo_rt_trigger_mm", "mm", "Inside the RT zone: press again after moving down this far (≤ RT Release).", rtOn],
    ["RT Release", "sayo_rt_release_mm", "mm", "Inside the RT zone: release after moving up this far.", rtOn],
  ],
  [
    ["Full Stroke", "sayo_full_stroke", "toggle", "Rapid trigger over the whole stroke (ignores the bounds).", rtOn],
    ["RT Upper Bound", "sayo_rt_upper_mm", "mm", "Depth where rapid trigger starts working.", bounded],
    ["RT Lower Bound", "sayo_rt_lower_mm", "mm", "Depth where rapid trigger stops working (keep it a bit above the full stroke).", bounded],
  ],
];

/** Which tablet: one we know the size of, or another typed in (the Aim page draws the area on it, #199). */
function TabletField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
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
    <>
      <div className="span-2">
        <Field label="Tablet" hint="Its active area: the Aim page draws your area on it.">
          <Select value={choice} onChange={(e) => pick(e.target.value)}>
            <option value="">Not set</option>
            {TABLETS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name} ({size(t.w, t.h)} mm)
              </option>
            ))}
            <option value="other">Other size</option>
          </Select>
        </Field>
      </div>
      {choice === "other" && (
        <>
          <NumberField label="Tablet width (mm)" value={s.tablet_w_mm} onChange={(v) => onChange({ tablet_w_mm: v })} step={0.1} min={0} max={600} hint="The tablet's active area, as its maker or OpenTabletDriver gives it." />
          <NumberField label="Tablet height (mm)" value={s.tablet_h_mm} onChange={(v) => onChange({ tablet_h_mm: v })} step={0.1} min={0} max={600} />
        </>
      )}
    </>
  );
}

/** The aim device's settings: hand, screen, and the tablet and its area, or the mouse's DPI and sensitivity. */
export function AimDetails({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  const num = (k: keyof Setup) => (v: number | null) => onChange({ [k]: v });
  return (
    <div className="setup-form">
      <div className="form-grid">
        <div className="span-2">
          <Field label="Pen / mouse hand">
            <Segmented label="Hand" block value={s.handedness} onChange={(v) => onChange({ handedness: v })} options={[{ value: "right", label: "Right" }, { value: "left", label: "Left" }]} />
          </Field>
        </div>
        <NumberField label="Screen width (px)" value={s.screen_w_px} onChange={(v) => onChange({ screen_w_px: v ?? 1920 })} step={1} min={640} max={7680} placeholder="1920" />
        <NumberField label="Screen height (px)" value={s.screen_h_px} onChange={(v) => onChange({ screen_h_px: v ?? 1080 })} step={1} min={480} max={4320} placeholder="1080" />
        {s.device === "tablet" ? (
          <>
            <TabletField value={s} onChange={onChange} />
            <NumberField label="Area width (mm)" value={s.area_w_mm} onChange={num("area_w_mm")} step={1} min={0} max={500} />
            <NumberField label="Area height (mm)" value={s.area_h_mm} onChange={num("area_h_mm")} step={1} min={0} max={500} />
            <NumberField label="Area X (mm)" value={s.area_x_mm} onChange={num("area_x_mm")} step={0.1} min={0} max={500} hint="Where the area sits on the tablet: OpenTabletDriver → Output → X (the centre of the area)." />
            <NumberField label="Area Y (mm)" value={s.area_y_mm} onChange={num("area_y_mm")} step={0.1} min={0} max={500} hint="OpenTabletDriver → Output → Y." />
          </>
        ) : (
          <>
            <div className="span-2">
              <NumberField label="Mouse DPI" value={s.mouse_dpi} onChange={num("mouse_dpi")} step={50} min={0} max={50000} />
            </div>
            <div className="span-2">
              <NumberField label="osu! sensitivity" value={s.ingame_sens} onChange={num("ingame_sens")} step={0.05} min={0} max={10} placeholder="1.0" />
            </div>
          </>
        )}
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
        <div className="form-grid">
          <div className="span-2">
            <NumberField label="Actuation point (mm)" value={s.actuation_mm} onChange={num("actuation_mm")} step={0.05} min={0} max={4} />
          </div>
          <div className="span-2">
            <NumberField
              label="Rapid-trigger sensitivity (mm)"
              value={s.rt_release_mm}
              onChange={(v) => onChange({ rt_press_mm: v, rt_release_mm: v })}
              step={0.05}
              min={0}
              max={2}
            />
          </div>
        </div>
      </div>
    );
  if (s.keyboard === "sayo")
    return (
      <div className="setup-form section">
        <h3 className="section__title">The values from the SayoDevice configurator (sayodevice.com → Key stroke); leave empty what you don't know</h3>
        <div className="sayo-grid">
          {SAYO.flat().filter(([, , , , matters]) => !matters || matters(s)).map(([label, key, kind, hint]) =>
            kind === "toggle" ? (
              <div key={key} className="field sayo-toggle">
                <Switch label={label} hint={hint} checked={key === "sayo_rt" ? rtOn(s) : !!s[key]} onChange={(v) => onChange({ [key]: v })} />
              </div>
            ) : (
              <NumberField key={key} label={`${label} (mm)`} hint={hint} value={s[key] as number | null} onChange={num(key)} step={0.05} min={0} max={6} />
            ),
          )}
        </div>
      </div>
    );
  return <p className="small muted">An ordinary keyboard clicks at a fixed point: nothing to set.</p>;
}

/** The osu! client the plays come from: stable and lazer record the keys differently. */
export function ClientField({ value: s, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  return (
    <Field label="osu! client" hint="stable and lazer record your keys differently.">
      <Segmented label="osu! client" block value={s.client} onChange={(v) => onChange({ client: v })} options={[{ value: "stable", label: "stable" }, { value: "lazer", label: "lazer" }]} />
    </Field>
  );
}

/** Everything after the aim device and the keys, for the setup guide: the aim's settings, then the keys'. */
export function SetupDetails({ value, onChange }: { value: Setup; onChange: (patch: SetupPatch) => void }) {
  return (
    <>
      <AimDetails value={value} onChange={onChange} />
      {value.keyboard !== "standard" && <KeyDetails value={value} onChange={onChange} />}
    </>
  );
}

/** The setup as it is saved: rapid trigger counts as on for a SayoDevice until it is switched off. */
export const setupToSave = (s: Setup): Schemas["SetupUpdate"] => ({ ...s, sayo_rt: s.keyboard === "sayo" ? s.sayo_rt ?? true : s.sayo_rt });
