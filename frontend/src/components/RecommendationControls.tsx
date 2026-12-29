import { type ReactNode, useEffect, useId, useState } from "react";

import { typed } from "../lib/format";
import { MAX_COMFORT, MAX_KAPPA } from "../lib/playlist";
import { Button, Checkbox, Field, IconChevronRight, IconSearch, Input, RangeSlider, Segmented, Select } from "../shared";

export interface RecommendationOptions {
  skill?: string;
  assessed?: string;
  ratings?: string;
  comfort?: number;
  kappa?: number;
  min_relevance?: number;
  exclude_played?: boolean;
  allow_hr?: boolean;
  allow_hd?: boolean;
  adjustable_dt?: boolean;
  min_rate?: number;
  max_rate?: number;
  /** the weak spot the playlist keeps to ("Practise this" on an analysis page, #144); maps without mods only */
  focus?: string;
  /** approach rates to keep to (with mods): none = around your level (without mods; with mods any), "any", "9.2-9.8" */
  ar?: string;
}

/** Skills no map is checked on (unless it is the target): accuracy can't be practised apart from the rest, the
 * approach rate range takes reading's place, and consistency isn't rated against what maps ask (#149). */
const NOT_ASSESSED = new Set(["accuracy", "reading", "consistency"]);

type ArMode = "level" | "any" | "choose";
const AR_DEFAULT: [number, number] = [9.2, 9.8];

/** The AR choice as applied back into the control: its mode and its range ("9.2-9.8"). */
function arChoice(applied: string | undefined, level: [number, number] | null): { mode: ArMode; range: [number, number] } {
  const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(applied ?? "");
  if (m) return { mode: "choose", range: [Number(m[1]), Number(m[2])] };
  return { mode: applied === "any" ? "any" : "level", range: level ?? AR_DEFAULT };
}

const SKILLS = [
  ["aim", "Jumps"], ["flow_aim", "Spaced streams"], ["speed", "Tapping speed"],
  ["stamina", "Stamina"], ["accuracy", "Accuracy"], ["sliders", "Sliders"],
  ["reading", "Reading"], ["consistency", "Consistency"],
] as const;

const skillName = (id: string) => SKILLS.find(([key]) => key === id)?.[1] ?? id;

/** Manual ratings as applied (a JSON object of numbers) back into the fields' texts. */
function ratingTexts(applied: string | undefined): Record<string, string> {
  try {
    const v: unknown = applied ? JSON.parse(applied) : null;
    if (typeof v !== "object" || v === null) return {};
    return Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number").map(([k, n]) => [k, String(n)]));
  } catch {
    return {};
  }
}

/** Draft every control locally; the one Show maps action applies the complete selection. The draft starts from
 * ``initial``, the selection applied last (a playlist come back to, #107); unless skills to assess were chosen there,
 * every skill with a rating (``measured``) is assessed, so no map asks one for much more than the player has. With
 * ``levels`` (Star Levels: the star rating each skill's playlist is made around, the comfort level moved toward the
 * skill's own level) there is no comfort difficulty, κₛ or relevance to set, and no other skill ratings to try: a skill
 * is a star level, not a 0–100 score (#126). */
export function RecommendationControls({ current, skills, measured, comfort, levels, levelAr = null, initial = {}, onApply, onDraft, after }: {
  current: string;
  /** the skills a playlist can be made for (the rating engine's: Star Levels has no consistency playlist, #166);
   * absent: every skill */
  skills?: readonly string[];
  measured: Record<string, number>;
  comfort: number;
  levels?: Record<string, number>;
  /** the AR range around the level (maps without mods): what "Around your level" keeps to */
  levelAr?: [number, number] | null;
  initial?: RecommendationOptions;
  onApply: (options: RecommendationOptions) => void;
  /** told the choices made so far, before they are applied: at the start and whenever one changes */
  onDraft?: (options: RecommendationOptions) => void;
  /** what follows the buttons */
  after?: ReactNode;
}) {
  const offered = SKILLS.filter(([id]) => !skills?.length || skills.includes(id));
  const [chosen, setSkill] = useState(initial.skill ?? current);
  // a skill chosen under the other engine that this one makes no playlist for: the playlist's own, else the first
  const skill = [chosen, current].find((id) => offered.some(([key]) => key === id)) ?? offered[0][0];
  const [panel, setPanel] = useState<"fine" | "ratings" | null>(null);
  const panelId = useId();
  const [assessed, setAssessed] = useState<string[] | null>(initial.assessed ? initial.assessed.split(",") : null);
  const [ratings, setRatings] = useState<Record<string, string>>(() => ratingTexts(initial.ratings));
  const [starsOverride, setStarsOverride] = useState<string | null>(initial.comfort !== undefined ? String(initial.comfort) : null);
  const stars = starsOverride ?? comfort.toFixed(2);
  const [kappa, setKappa] = useState(String(initial.kappa ?? 0.5));
  const [relevance, setRelevance] = useState(String(initial.min_relevance ?? 0.3));
  const [excludePlayed, setExcludePlayed] = useState(initial.exclude_played ?? true);
  const [allowHr, setAllowHr] = useState(!!initial.allow_hr);
  const [allowHd, setAllowHd] = useState(!!initial.allow_hd);
  const [adjustableDt, setAdjustableDt] = useState(!!initial.adjustable_dt);
  const [minRate, setMinRate] = useState((initial.min_rate ?? 1.1).toFixed(2));
  const [maxRate, setMaxRate] = useState((initial.max_rate ?? 2).toFixed(2));
  const [ar, setAr] = useState(() => arChoice(initial.ar, levelAr));
  const rated = SKILLS.map(([id]) => id).filter((id) => measured[id] !== undefined);
  const selected = [skill, ...(assessed ?? rated).filter((id) => id !== skill && !NOT_ASSESSED.has(id))];
  const modded = allowHr || allowHd || adjustableDt;
  const tenth = (v: number) => v.toFixed(1);
  const byLevel = levels !== undefined;
  // each number typed is one that can be: a field that isn't is marked, and no maps are searched with it (#213)
  const starsOk = starsOverride === null || typed(stars, 0.1, MAX_COMFORT);
  const kappaOk = typed(kappa, 0, MAX_KAPPA);
  const relevanceOk = typed(relevance, 0, 1);
  const ratingOk = (n: string) => n.trim() === "" || typed(n, 0, 100);
  const rateOk = (n: string) => typed(n, 1.1, 2) && Math.abs(Number(n) * 100 - Math.round(Number(n) * 100)) < 1e-8;
  const inOrder = Number(minRate) <= Number(maxRate);
  const valid = (byLevel || (starsOk && kappaOk && relevanceOk && Object.values(ratings).every(ratingOk))) &&
    (!adjustableDt || (rateOk(minRate) && rateOk(maxRate) && inOrder));

  const choice = (): RecommendationOptions => {
    const manual = Object.fromEntries(Object.entries(ratings).filter(([, value]) => value.trim() !== "")
      .map(([key, value]) => [key, Number(value)]));
    return {
      skill,
      assessed: selected.join(","),
      // Star Levels: no ratings to try or comfort; κₛ is unused (the skill's level moves the playlist), and relevance keeps
      // its default
      ratings: !byLevel && Object.keys(manual).length ? JSON.stringify(manual) : undefined,
      comfort: !byLevel && starsOverride !== null ? Number(stars) : undefined,
      kappa: byLevel ? 0.5 : Number(kappa),
      min_relevance: byLevel ? 0.3 : Number(relevance),
      exclude_played: excludePlayed,
      allow_hr: allowHr,
      allow_hd: allowHd,
      adjustable_dt: adjustableDt,
      min_rate: Number(minRate),
      max_rate: Number(maxRate),
      ar: ar.mode === "level" ? undefined : ar.mode === "any" ? "any" : `${tenth(ar.range[0])}-${tenth(ar.range[1])}`,
    };
  };
  const draft = valid ? JSON.stringify(choice()) : null;
  useEffect(() => {
    if (draft) onDraft?.(JSON.parse(draft) as RecommendationOptions);
  }, [draft, onDraft]);

  const arrow = <IconChevronRight className="turns" />;
  const kept: [number, number] | null = ar.mode === "choose" ? ar.range : ar.mode === "level" && !modded ? levelAr : null;

  return (
    <>
      <div className="search-form">
        <Field label="Skill">
          <Select aria-label="Target skill" value={skill} onChange={(event) => {
            setAssessed((previous) => previous?.filter((id) => id !== skill) ?? null);
            setSkill(event.target.value);
          }}>
            {offered.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Select>
        </Field>
        <Button variant="primary" size="lg" className="search-form__show" disabled={!valid} onClick={() => onApply(choice())}>
          <IconSearch /> Show maps
        </Button>
        <Button aria-expanded={panel === "fine"} aria-controls={panelId} onClick={() => setPanel(panel === "fine" ? null : "fine")}>
          Fine-tune {arrow}
        </Button>
        {!byLevel && (
          <Button aria-expanded={panel === "ratings"} aria-controls={panelId} onClick={() => setPanel(panel === "ratings" ? null : "ratings")}>
            Try other skill ratings {arrow}
          </Button>
        )}
        {after}
      </div>

      {panel === "fine" && (
        <div className="fine-tune" id={panelId} role="region" aria-label="Fine-tune">
          <div>
            <h3>Maps</h3>
            <div className="fine-tune__checks fine-tune__checks--column">
              <Checkbox checked={excludePlayed} onChange={setExcludePlayed}>Hide maps I have already completed</Checkbox>
              <Checkbox checked={allowHr} onChange={setAllowHr}>Allow Hard Rock</Checkbox>
              <Checkbox checked={allowHd} onChange={setAllowHd}>Allow Hidden</Checkbox>
              <Checkbox checked={adjustableDt} onChange={setAdjustableDt}>Search adjustable DT</Checkbox>
            </div>
            {adjustableDt && (
              <div className="fine-tune__fields">
                <Field label="Minimum DT rate"><Input type="number" min="1.10" max="2.00" step="0.01" aria-invalid={!rateOk(minRate) || !inOrder || undefined} value={minRate} onChange={(event) => setMinRate(event.target.value)} /></Field>
                <Field label="Maximum DT rate"><Input type="number" min="1.10" max="2.00" step="0.01" aria-invalid={!rateOk(maxRate) || !inOrder || undefined} value={maxRate} onChange={(event) => setMaxRate(event.target.value)} /></Field>
              </div>
            )}
            {byLevel ? (
              <p className="fine-tune__note">
                Difficulty:{" "}
                {levels[skill] !== undefined
                  ? `${levels[skill].toFixed(2)}★: your comfort level moved toward your ${skillName(skill)} level, as far as it is likely at least and half a star at most.`
                  : `your comfort level (${skillName(skill)} has no measured star level).`}
              </p>
            ) : (
              <div className="fine-tune__fields">
                <Field label="Star adjustment" hint="How far the maps may move from your comfort level towards your level in this skill, in stars (up to 5).">
                  <Input type="number" min="0" max={MAX_KAPPA} step="0.1" aria-invalid={!kappaOk || undefined} value={kappa} onChange={(event) => setKappa(event.target.value)} />
                </Field>
                <Field label="Min. relevance" hint="How much a map must train this skill.">
                  <Input type="number" min="0" max="1" step="0.05" aria-invalid={!relevanceOk || undefined} value={relevance} onChange={(event) => setRelevance(event.target.value)} />
                </Field>
              </div>
            )}
          </div>
          <div>
            <h3>Approach rate</h3>
            <Segmented
              label="Approach rate"
              size="sm"
              value={ar.mode}
              onChange={(mode) => setAr({ mode, range: mode === "choose" && ar.mode !== "choose" ? (levelAr ?? AR_DEFAULT) : ar.range })}
              options={[
                { value: "level", label: levelAr && !modded ? `Around your level (${tenth(levelAr[0])}–${tenth(levelAr[1])})` : "Around your level" },
                { value: "any", label: "Any AR" },
                { value: "choose", label: "Choose" },
              ]}
            />
            {ar.mode === "choose" && (
              <RangeSlider label="AR (with mods)" min={5} max={11} step={0.1} value={ar.range} format={tenth}
                onChange={(range) => setAr({ mode: "choose", range })} />
            )}
            <p className="fine-tune__ar">{kept ? `AR ${tenth(kept[0])} to ${tenth(kept[1])}` : "Any AR"}</p>
            <p className="fine-tune__note">
              Counted with mods. HR and DT raise it.
              {ar.mode === "level" && modded && " With mods on, any AR is kept. Choose a range to limit it."}
            </p>
          </div>
          <div>
            <h3>Skills to check</h3>
            <div className="fine-tune__checks">
              {SKILLS.filter(([id]) => id === skill || !NOT_ASSESSED.has(id)).map(([id, label]) => (
                <Checkbox key={id} checked={selected.includes(id)} disabled={id === skill}
                  onChange={(on) => setAssessed(on ? [...selected, id] : selected.filter((value) => value !== id))}>
                  {label}
                </Checkbox>
              ))}
            </div>
            <p className="fine-tune__note">
              A map that asks for more than half a star above your level in one of these is left out. The skill you practise is always checked.
            </p>
          </div>
        </div>
      )}
      {panel === "ratings" && !byLevel && (
        <div className="fine-tune fine-tune--ratings" id={panelId} role="region" aria-label="Skill ratings">
          <Field label="Comfort difficulty" help="Your starting difficulty in stars, up to 15.">
            <Input type="number" min="0.1" max={MAX_COMFORT} step="0.01" aria-invalid={!starsOk || undefined} value={stars} onChange={(event) => setStarsOverride(event.target.value)} />
          </Field>
          {SKILLS.map(([id, label]) => (
            <Field key={id} label={label} help={`Measured: ${measured[id] === undefined ? "unknown" : measured[id].toFixed(0)}`}>
              <Input type="number" min="0" max="100" step="1" aria-invalid={!ratingOk(ratings[id] ?? "") || undefined}
                value={ratings[id] ?? (measured[id] === undefined ? "" : String(Math.round(measured[id])))}
                onChange={(event) => setRatings({ ...ratings, [id]: event.target.value })} />
            </Field>
          ))}
          <p className="fine-tune__note">
            The measured values come from your replays. What you type is used instead for the next search. Leave a field empty to use the measured value.
          </p>
        </div>
      )}
    </>
  );
}
