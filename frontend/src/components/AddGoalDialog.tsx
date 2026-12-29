import { useId, useState } from "react";

import type { Schemas } from "../api/client";
import { isoDay } from "../lib/format";
import { atTop, dayWords, goalFor, goalProblem, goalWords, nextTarget, paceWords, roundTarget, startSkill } from "../lib/goals";
import { Alert, Button, DatePicker, Dialog, Field, IconPlus, Input, Toggle } from "../shared";
import { GoalValue } from "./GoalValue";

type Goals = Schemas["GoalsOut"];
type Goal = Schemas["GoalOut"];

const WEEKS = [2, 4, 8] as const;

/**
 * "Add a goal": a button per skill, then the target and by when. It opens with ``asked`` (a link from another page),
 * else the weakest skill without a goal. A skill that has a goal can be chosen too: its goal is changed (``old`` in
 * ``onSave``), it never gets a second one.
 */
export function AddGoalDialog({ goals, asked, busy, error, onSave, onPick, onClose }: {
  goals: Goals;
  asked?: string | null;
  /** the goal is being saved */
  busy: boolean;
  /** why the last try failed */
  error?: string | null;
  onSave: (goal: Schemas["GoalCreate"], old: Goal | undefined) => void;
  /** another skill was chosen: the last try's error is over */
  onPick: () => void;
  onClose: () => void;
}) {
  const [start] = useState(() => startSkill(goals, asked));
  const [skill, setSkill] = useState(start?.key);
  const [target, setTarget] = useState(start ? String(nextTarget(start.value, start.unit)) : "");
  const [deadline, setDeadline] = useState(() => isoDay(28));
  const id = useId();
  const today = isoDay();
  const chosen = goals.skills.find((s) => s.key === skill);
  if (!chosen) return null;

  const old = goalFor(goals, chosen.key);
  const wanted = target.trim() === "" ? NaN : Number(target);
  const problem = goalProblem(chosen, wanted, deadline, today);
  const stars = chosen.unit === "stars";
  const save = () => {
    if (!problem && !busy) onSave({ skill: chosen.key, target: roundTarget(wanted), deadline }, old);
  };

  return (
    <Dialog
      className="add-goal"
      title="Add a goal"
      onClose={onClose}
      foot={
        <>
          <Button className="add-goal__cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" className="goals__add" disabled={problem !== null || busy} onClick={save}>
            <IconPlus /> {old ? "Change goal" : "Add goal"}
          </Button>
        </>
      }
    >
      <div>
        <p id={`${id}-skill`} className="add-goal__label">Skill</p>
        <div className="skill-picks" role="group" aria-labelledby={`${id}-skill`}>
          {goals.skills.map((s) => (
            <Toggle
              key={s.key}
              className="skill-pick"
              pressed={s.key === chosen.key}
              disabled={atTop(s)}
              onClick={() => {
                setSkill(s.key);
                setTarget(String(nextTarget(s.value, s.unit)));
                onPick();
              }}
            >
              <span>{s.label}</span>
              <small>
                Now <GoalValue value={s.value} unit={s.unit} digits={2} />
                {atTop(s) ? ", can't go higher" : goalFor(goals, s.key) && ", goal set"}
              </small>
            </Toggle>
          ))}
        </div>
      </div>
      <div className="add-goal__when">
        <Field label={stars ? "Target in stars" : "Target, up to 100"}>
          <Input type="number" min={0} max={stars ? 15 : 100} step={stars ? 0.1 : 1} value={target} aria-describedby={`${id}-says`}
            aria-invalid={problem !== null} onChange={(e) => setTarget(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        {/* buttons, so not inside a <label> like the other field */}
        <div role="group" aria-labelledby={`${id}-by`}>
          <p id={`${id}-by`} className="add-goal__label">By</p>
          <div className="add-goal__dates">
            <div className="add-goal__weeks">
              {WEEKS.map((w) => (
                <Toggle key={w} className="add-goal__week" pressed={deadline === isoDay(w * 7)} onClick={() => setDeadline(isoDay(w * 7))}>
                  {w} weeks
                </Toggle>
              ))}
            </div>
            <DatePicker label="Deadline" min={today} value={deadline} onChange={setDeadline} />
          </div>
        </div>
      </div>
      <div id={`${id}-says`} role="status">
        <p className={problem ? "add-goal__problem" : undefined}>{problem ?? paceWords(chosen, wanted, deadline, today)}</p>
        {old && (
          <p className="add-goal__old">
            Your goal now is {goalWords(old.target, old.unit)} by {dayWords(old.deadline)}. If you change it, its progress starts again today.
          </p>
        )}
      </div>
      {error && <Alert tone="bad">{error}</Alert>}
    </Dialog>
  );
}
