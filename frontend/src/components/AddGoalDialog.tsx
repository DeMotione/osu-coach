import { useState } from "react";

import type { Schemas } from "../api/client";
import { useAddGoal } from "../api/queries";
import { isoDay } from "../lib/format";
import { blockedSkills, goalValue, nextTarget } from "../lib/goals";
import { DatePicker } from "./DateRangePicker";
import { IconPlus } from "./icons";
import { Alert, Button, Dialog, Field, Input, Toggle } from "./ui";

type Goals = Schemas["GoalsOut"];

const WEEKS = [2, 4, 8] as const;

/** "Add goal" and its dialog: the goals you have, a button per skill, then the target and by when. */
export function AddGoal({ goals }: { goals: Goals }) {
  const [open, setOpen] = useState(false);
  const usable = goals.has_profile && goals.skills.length > 0;
  return (
    <>
      <Button
        variant="primary"
        disabled={!usable}
        title={usable ? undefined : "Analyse your replays first: goals follow your skill scores."}
        onClick={() => setOpen(true)}
      >
        <IconPlus /> Add goal
      </Button>
      {open && <AddGoalDialog goals={goals} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddGoalDialog({ goals, onClose }: { goals: Goals; onClose: () => void }) {
  const add = useAddGoal();
  const blocked = blockedSkills(goals);
  const active = goals.open.filter((g) => g.state !== "paused");
  const [skill, setSkill] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState(isoDay(28));
  const chosen = goals.skills.find((s) => s.key === skill);

  const pick = (s: Goals["skills"][number]) => {
    setSkill(s.key);
    setTarget(String(nextTarget(s.value, s.unit)));
    add.reset();
  };
  const stars = chosen?.unit === "stars";

  return (
    <Dialog
      title="Add a goal"
      onClose={onClose}
      foot={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!chosen || !target || !deadline || add.isPending}
            onClick={() => chosen && add.mutate({ skill: chosen.key, target: Number(target), deadline }, { onSuccess: onClose })}
          >
            <IconPlus /> Add goal
          </Button>
        </>
      }
    >
      <section>
        <h3 className="section__title">Your goals</h3>
        {active.length ? (
          <div className="add-goal__chips">
            {active.map((g) => (
              <span key={g.id} className="chip">
                {g.label} → {goalValue(g.target, g.unit)} by {g.deadline}
              </span>
            ))}
          </div>
        ) : (
          <p className="small muted">None yet.</p>
        )}
      </section>
      <section>
        <h3 className="section__title">Skill</h3>
        <div className="skill-picks" role="group" aria-label="Skill">
          {goals.skills.map((s) => {
            const why = blocked.get(s.key);
            return (
              <Toggle
                key={s.key}
                className="skill-pick"
                pressed={skill === s.key}
                disabled={why !== undefined}
                onClick={() => pick(s)}
              >
                <span>{s.label}</span>
                <small>{why ?? `now ${goalValue(s.value, s.unit)}`}</small>
              </Toggle>
            );
          })}
        </div>
      </section>
      {chosen && (
        <section className="add-goal__when">
          <Field label={stars ? `Target in stars (now ${goalValue(chosen.value, "stars")})` : `Target (now ${goalValue(chosen.value)})`}>
            <Input type="number" min={stars ? Math.ceil(chosen.value * 10 + 0.01) / 10 : Math.ceil(chosen.value + 0.01)}
              max={stars ? 15 : 100} step={stars ? 0.1 : 1} value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
          {/* buttons, so not inside a <label> like the other fields */}
          <div className="field" role="group" aria-labelledby="add-goal-by">
            <span id="add-goal-by" className="field__label">By</span>
            <div className="add-goal__dates">
              {WEEKS.map((w) => (
                <Toggle key={w} className="pill" pressed={deadline === isoDay(w * 7)} onClick={() => setDeadline(isoDay(w * 7))}>
                  {w} weeks
                </Toggle>
              ))}
              <DatePicker label="Deadline" min={isoDay()} value={deadline} onChange={setDeadline} />
            </div>
          </div>
        </section>
      )}
      {add.isError && <Alert tone="bad">{add.error.message}</Alert>}
    </Dialog>
  );
}
