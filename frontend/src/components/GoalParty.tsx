import { type CSSProperties, useEffect, useState } from "react";

import type { Schemas } from "../api/client";
import { dayWords, goalFeat, goalStory } from "../lib/goals";
import { Button, Dialog, PartyArt, Stat } from "../shared";
import { GoalValue } from "./GoalValue";

type Goal = Schemas["GoalOut"];
type Story = ReturnType<typeof goalStory>;

const STEP_MS = 280; // from one day to the next; a long goal goes faster
const LONGEST_MS = 5000;
const REST_MS = 700; // on the goal, before the party
const still = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A reached goal's party (#231): the way to it day by day, then the girl of the loading screens throwing confetti, and
 * the goal can go. Skip goes straight to her; so does "reduce motion", and a goal of which only the end is known.
 */
export function GoalParty({ goal, points, color, busy, onRemove, onClose }: {
  goal: Goal;
  /** its skill day by day, if the chart has it */
  points?: Schemas["HistoryPoint"][];
  /** its skill's colour in the chart */
  color?: string;
  busy: boolean;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [story] = useState(() => goalStory(goal, points)); // as it was opened: new data doesn't start it again
  const [party, setParty] = useState(() => story.length < 2 || still());
  return (
    <Dialog
      title={party ? "You did it!" : "How you got there"}
      className="goal-party"
      onClose={onClose}
      foot={
        party ? (
          <>
            {/* the focus was on Skip, which is gone; never on the button that removes */}
            <Button autoFocus onClick={onClose}>Keep it</Button>
            <Button variant="primary" disabled={busy} onClick={onRemove}>Remove goal</Button>
          </>
        ) : (
          <Button autoFocus onClick={() => setParty(true)}>Skip</Button>
        )
      }
    >
      {party ? (
        <div className="goal-party__stage">
          <PartyArt />
          <p className="goal-party__feat" role="status">{goalFeat(goal)}</p>
        </div>
      ) : (
        <Climb goal={goal} story={story} color={color} onEnd={setParty} />
      )}
    </Dialog>
  );
}

const W = 480;
const H = 220;
const PAD = 16;

/** The line growing day by day up to the goal. ``onEnd`` must stay the same function. */
function Climb({ goal, story, color, onEnd }: { goal: Goal; story: Story; color?: string; onEnd: (end: true) => void }) {
  const steps = story.length - 1;
  const [at, setAt] = useState(0); // how far along the days: 0 to ``steps``
  useEffect(() => {
    const length = Math.min(LONGEST_MS, Math.max(1200, steps * STEP_MS));
    let start: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now;
      const gone = now - start;
      if (gone >= length + REST_MS) return onEnd(true);
      setAt(Math.min(1, gone / length) * steps);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [steps, onEnd]);

  const values = story.map((s) => s.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (i: number) => PAD + (i / steps) * (W - 2 * PAD);
  const y = (v: number) => (high > low ? H - PAD - ((v - low) / (high - low)) * (H - 2 * PAD) : H / 2);
  const day = Math.floor(at);
  const next = Math.min(day + 1, steps);
  const head = [x(at), y(values[day] + (values[next] - values[day]) * (at - day))];
  const passed = values.slice(0, day + 1).map((v, i) => [x(i), y(v)]);
  const there = at >= steps;
  const line = { "--dot": color } as CSSProperties;
  return (
    <div className="goal-party__stage" style={line}>
      <p className="goal-party__skill"><i className="goals__dot" />{goal.label}</p>
      <div className="goal-party__numbers">
        <Stat label="Day" value={dayWords(story[day].day)} />
        <Stat label={goal.unit === "stars" ? "Level" : "Score"} value={<GoalValue value={story[day].value} unit={goal.unit} />} />
        <Stat label="Goal" value={<GoalValue value={goal.target} unit={goal.unit} />} />
      </div>
      <svg className="goal-party__climb" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <line className="goal-party__target" x1={PAD} x2={W - PAD} y1={y(goal.target)} y2={y(goal.target)} />
        <polyline className="goal-party__line" points={[...passed, head].map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")} />
        {steps <= 40 && passed.map(([cx, cy], i) => <circle key={i} className="goal-party__day" cx={cx} cy={cy} r="5" />)}
        <circle className="goal-party__head" cx={head[0]} cy={head[1]} r={there ? 11 : 8} />
      </svg>
    </div>
  );
}
