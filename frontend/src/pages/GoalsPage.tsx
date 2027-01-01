import { type CSSProperties, type MouseEvent, type ReactNode, useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router";

import type { Schemas } from "../api/client";
import { useAddGoal, useAddPlan, useGoals, useRemoveGoal } from "../api/queries";
import { Chart } from "../charts/Chart";
import { chartTheme, type ChartTheme } from "../charts/palette";
import { goalColor, goalsChart } from "../charts/progress";
import { AddGoalDialog } from "../components/AddGoalDialog";
import { GoalParty } from "../components/GoalParty";
import { GoalValue } from "../components/GoalValue";
import { cx } from "../lib/cx";
import { atTop, cannotReturn, dayCount, dayWords, goalNumber, goalWords, listWords, nextGoals } from "../lib/goals";
import { PRACTISABLE, type PractiseSkill } from "../lib/practise";
import { useTheme } from "../lib/theme";
import {
  Alert, BigAnswer, Button, ButtonLink, ChartPanel, EmptyState, ErrorCard, IconFolder, IconPlus, IconTrash, IconTrophy, LoadingPage, Page, PractiseLink, SectionHead, Stat,
  StepCircle, useBubble,
} from "../shared";

type Goals = Schemas["GoalsOut"];
type Goal = Schemas["GoalOut"];

/** Goals: am I getting there? */
export default function GoalsPage() {
  return (
    <Page title="Goals">
      <GoalsTab />
    </Page>
  );
}

export function GoalsTab() {
  const q = useGoals();
  if (q.isPending) return <LoadingPage tiles={3} />;
  if (q.error) return <ErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  return <GoalsBody goals={q.data} />;
}

/** What happened to the goals last, in a line under the answer: a goal removed (and why Undo failed), or a change that
 * failed after its window was closed. */
type Notice = { removed: Goal; error?: string } | { error: string };

function GoalsBody({ goals }: { goals: Goals }) {
  const [search, setSearch] = useSearchParams();
  const asked = search.get("add"); // "Make this a goal" on another page: /goals?add=accuracy
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [party, setParty] = useState<Goal | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { dark } = useTheme();
  const add = useAddGoal();
  const remove = useRemoveGoal();

  const usable = goals.has_profile && goals.skills.some((s) => !atTop(s));
  const open = usable && (adding || asked !== null);
  const close = () => {
    setAdding(false);
    // out of the address too, so a reload or Back doesn't open it again
    if (asked !== null) setSearch((s) => { s.delete("add"); return s; }, { replace: true });
  };

  // a goal is changed by removing it and adding the new one (the API has no other way): when that fails, the old one
  // is put back, and the player is told either way
  const save = async (goal: Schemas["GoalCreate"], old: Goal | undefined) => {
    setSaving(true);
    setSaveError(null);
    setNotice(null);
    try {
      if (old) await remove.mutateAsync(old.id);
      try {
        await add.mutateAsync(goal);
        close();
      } catch (e) {
        if (!old) throw e;
        const was = `Your goal for ${old.label}, ${goalWords(old.target, old.unit)} by ${dayWords(old.deadline)},`;
        const back = await add.mutateAsync({ skill: old.skill, target: old.target, deadline: old.deadline }).then(() => true, () => false);
        throw new Error(`${message(e)} ${was} ${back ? "is back as it was, counted from today." : "couldn't be put back either. Please add it again."}`, { cause: e });
      }
    } catch (e) {
      setSaveError(message(e));
    } finally {
      setSaving(false);
    }
  };

  const removeGoal = (goal: Goal) => {
    setSaveError(null);
    remove.mutate(goal.id, {
      onSuccess: () => setNotice({ removed: goal }),
      onError: (e) => setNotice({ error: `Your goal for ${goal.label} couldn't be removed. ${message(e)}` }),
    });
  };
  const undo = (goal: Goal) =>
    add.mutate(
      { skill: goal.skill, target: goal.target, deadline: goal.deadline },
      { onSuccess: () => setNotice(null), onError: (e) => setNotice({ removed: goal, error: `Your goal for ${goal.label} couldn't be added again. ${message(e)}` }) },
    );

  const busy = saving || add.isPending || remove.isPending;
  const some = goals.open.length + goals.done.length > 0;
  const chosen = goals.history.some((h) => h.goal_id === picked) ? picked : null;
  return (
    <>
      <div className="goals">
        <section className="card">
          <SectionHead
            title="Are you getting there?"
            hint="The days until your next goal ends, and how all your goals are going."
            actions={
              <Button variant="primary" className="goals__add" disabled={!usable} title={usable ? undefined : "Analyse your replays first. Goals follow your skill levels."}
                onClick={() => { setSaveError(null); setAdding(true); }}>
                <IconPlus /> Add goal
              </Button>
            }
          />
          {some ? <Answer goals={goals} /> : goals.has_profile && <NoGoals goals={goals} />}
          <div role="status">
            {notice && ("removed" in notice ? <Removed goal={notice.removed} error={notice.error} busy={busy} onUndo={() => undo(notice.removed)} /> : <p className="goals__bad">{notice.error}</p>)}
            {!open && saveError && <p className="goals__bad">{saveError}</p>}
          </div>
          {!goals.has_profile && (
            <EmptyState icon={<IconFolder />} title="No replays analysed yet" action={<ButtonLink variant="primary" to="/replays">Go to Replays</ButtonLink>}>
              Scan your replays on the Replays page and press Analyse replays. Goals follow your skill levels.
            </EmptyState>
          )}
        </section>
        {some && <YourGoals goals={goals} chosen={chosen} onChoose={setPicked} onRemove={removeGoal} onCelebrate={setParty} busy={busy} />}
        {goals.history.length > 0 && <DayByDay goals={goals} chosen={chosen} />}
        {goals.has_profile && <Plan goals={goals} onMade={() => setNotice(null)} />}
      </div>
      {open && (
        <AddGoalDialog goals={goals} asked={asked} busy={saving} error={saveError} onPick={() => setSaveError(null)} onClose={close}
          onSave={(goal, old) => void save(goal, old)} />
      )}
      {party && (
        <GoalParty goal={party} points={goals.history.find((h) => h.goal_id === party.id)?.points} color={goalColor(party.skill, chartTheme(dark))} busy={busy}
          onClose={() => setParty(null)}
          onRemove={() => {
            setParty(null);
            removeGoal(party);
          }} />
      )}
    </>
  );
}

const message = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  return /[.!?]$/.test(text) ? text : `${text}.`;
};

/** How long until the next goal ends, which goals those are, and how many there are. */
function Answer({ goals }: { goals: Goals }) {
  const next = nextGoals(goals.open);
  const which = next && listWords(next.goals.map((g) => `${g.label} to ${goalWords(g.target, g.unit)}`));
  const by = next && dayWords(next.goals[0].deadline);
  const [value, words, note] = !next
    ? goals.open.length
      ? ["Paused", "is all your open goals are", "Add a new goal to follow a skill again."]
      : ["Done", "with every goal you set", "You reached all your goals. Add a new one, or make a plan from your weakest skills below."]
    : next.days < 0
      ? [dayCount(-next.days), "past the date of your last goal", `${which}, was for ${by}.`]
      : next.days === 0
        ? ["Today", "your next goal ends", `${which}, by ${by}.`]
        : [dayCount(next.days), "until your next goal", `${which}, by ${by}.`];
  return (
    <BigAnswer value={value} words={words} note={note} tone={next && next.days < 0 ? "bad" : undefined}>
      <Stat label="Open goals" value={goals.open.length} />
      <Stat label="Reached" value={goals.done.length} />
      <Stat label="Behind or overdue" value={goals.behind} />
    </BigAnswer>
  );
}

function NoGoals({ goals }: { goals: Goals }) {
  return (
    <div className="goals__none">
      <StepCircle><IconPlus /></StepCircle>
      <div>
        <p className="goals__none-title">No open goals yet</p>
        <p>
          {!goals.skills.length
            ? "None of your skills is measured yet. Play and analyse more maps, then set a goal."
            : goals.suggested.length
              ? "Add one, or make a plan from your weakest skills below."
              : "Add one for a skill you want to get better at."}
        </p>
      </div>
    </div>
  );
}

/** "Removed your goal for Jumps." and Undo: the goal is added again, or why it can't be. A reached one is over: well done. */
function Removed({ goal, error, busy, onUndo }: { goal: Goal; error?: string; busy: boolean; onUndo: () => void }) {
  const gone = goal.state === "done" ? "You reached it, well done!" : cannotReturn(goal);
  return (
    <div className="goals__removed">
      <p className={error ? "goals__bad" : undefined}>{error ?? `Removed your goal for ${goal.label}.${gone ? ` ${gone}` : ""}`}</p>
      {!gone && <Button className="goals__undo" disabled={busy} onClick={onUndo}>{error ? "Try again" : "Undo"}</Button>}
    </div>
  );
}

/** Every goal and how it is going: the open ones, then the ones reached. */
function YourGoals({ goals, chosen, onChoose, onRemove, onCelebrate, busy }: {
  goals: Goals;
  chosen: string | null;
  onChoose: (id: string | null) => void;
  onRemove: (goal: Goal) => void;
  /** a reached goal's party, where it can be removed */
  onCelebrate: (goal: Goal) => void;
  busy: boolean;
}) {
  const charted = new Set(goals.history.map((h) => h.goal_id));
  return (
    <section className="card">
      <div>
        <SectionHead
          title="Your goals"
          hint="Progress counts from the day you added the goal. Now is your level from all your replays. On track means you are at least as far as the time that has passed. Goals belong to the way of measuring they were set with. The others come back when you switch it back in Settings."
        />
        <p className="goals__text">{charted.size > 0 && "Click a goal to see only its line in the chart. "}Practise this opens Practice with that skill.</p>
      </div>
      <div className="goals__table-wrap">
        <table className="table goals__table">
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col" className="center">Now</th>
              <th scope="col" className="center">Target</th>
              <th scope="col">Progress</th>
              <th scope="col" className="num">By</th>
              <th scope="col" className="num">Status</th>
              <th scope="col"><span className="visually-hidden">Practise, celebrate or remove</span></th>
            </tr>
          </thead>
          <tbody>
            {[...goals.open, ...goals.done].map((g) => (
              <GoalRow key={g.id} goal={g} charted={charted.has(g.id)} chosen={g.id === chosen} busy={busy}
                onChoose={() => onChoose(g.id === chosen ? null : g.id)} onRemove={() => onRemove(g)} onCelebrate={() => onCelebrate(g)} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const STATUS: Record<Goal["state"], ["good" | "bad" | "muted", string]> = {
  done: ["good", "Reached"],
  "on track": ["good", "On track"],
  behind: ["bad", "Behind"],
  overdue: ["bad", "Overdue"],
  "no data": ["muted", "No data"],
  paused: ["muted", "Paused"],
};

/** The colour of a skill's dot: its line's in the chart. */
const dotColor = (skill: string, dark: boolean) => ({ "--dot": goalColor(skill, chartTheme(dark)) }) as CSSProperties;

/** Why a paused goal isn't followed, and what to do about it. */
function pausedWhy(goal: Goal): string {
  switch (goal.paused_reason) {
    case "old_scale":
      return "Set on the previous rating scale, which no longer matches your scores. Add a new goal to follow this skill.";
    case "accuracy":
      return "Set on the previous accuracy scale. Add a new goal to follow the score as it is measured now.";
    case "unit":
      return "Set as a score from 0 to 100. Star Levels now counts this skill in stars, so add a new goal in stars.";
    default:
      return "This goal isn't followed now.";
  }
}

function GoalRow({ goal, charted, chosen, busy, onChoose, onRemove, onCelebrate }: {
  goal: Goal;
  /** it has a line in the chart: a click shows only that */
  charted: boolean;
  chosen: boolean;
  busy: boolean;
  onChoose: () => void;
  onRemove: () => void;
  onCelebrate: () => void;
}) {
  const { dark } = useTheme();
  const { unit, state } = goal;
  const [tone, word] = STATUS[state];
  const done = state === "done";
  const paused = state === "paused";
  const dot = charted ? dotColor(goal.skill, dark) : undefined;
  const percent = Math.round((goal.progress ?? 0) * 100);
  const way = done ? "You made it" : state === "no data" ? "Not measured in the replays analysed now" : `${percent}% of the way, ${goalWords(goal.left ?? 0, unit, 2)} to go`;
  const bar = { "--way": `${percent}%` } as CSSProperties;
  const name = (
    <>
      <b className="goal__title"><i className="goals__dot" style={dot} />{goal.label}</b>
      <span className="goals__sub">
        {goal.start !== null && `From ${goalWords(goal.start, unit)}`}
        {done && goal.score_source === "legacy" && `${goal.start !== null ? ", " : ""}previous rating scale`}
      </span>
    </>
  );
  // the whole row can be clicked; for the keyboard its first cell holds the button
  const click = (e: MouseEvent) => {
    if (charted && !(e.target as HTMLElement).closest(".goals__do")) onChoose();
  };
  return (
    <tr className={cx("goal-row", charted && "selectable", chosen && "selected", (done || paused) && "goal-row--quiet")} onClick={click}>
      <td className="goals__skill">
        {charted ? <button type="button" className="goals__pick" aria-pressed={chosen}>{name}</button> : <div className="goals__pick">{name}</div>}
      </td>
      <td className="center goals__now" data-label="Now"><GoalValue value={goal.current} unit={unit} digits={2} /></td>
      <td className="center goals__target" data-label="Target"><b><GoalValue value={goal.target} unit={unit} /></b></td>
      <td className="goals__progress">
        {paused ? (
          <span className="goals__sub">{pausedWhy(goal)}</span>
        ) : (
          <>
            <span className="goals__bar" aria-hidden="true"><i style={bar} /></span>
            <span className="goals__sub">{way}</span>
          </>
        )}
      </td>
      <td className="num goals__by">
        {dayWords(done && goal.done ? goal.done : goal.deadline)}
        <span className="goals__sub">{done ? `Set ${dayWords(goal.created)}` : paused ? "Original date" : daysLeft(goal.days_left)}</span>
      </td>
      <td className={`num goals__status goals__status--${tone}`}>{word}</td>
      <td className="goals__do">
        <div>
          {PRACTISABLE.has(goal.skill) && (
            <PractiseLink practise={{ skill: goal.skill as PractiseSkill }}>
              <span>Practise this<span className="visually-hidden">, {goal.label}</span></span>
            </PractiseLink>
          )}
          {done ? (
            <RowButton name={`Celebrate your goal for ${goal.label}`} says="You did it! See how, then remove it" cheer disabled={busy} onClick={onCelebrate}><IconTrophy /></RowButton>
          ) : (
            <RowButton name={`Remove the goal for ${goal.label}`} says="Remove this goal" disabled={busy} onClick={onRemove}><IconTrash /></RowButton>
          )}
        </div>
      </td>
    </tr>
  );
}

const daysLeft = (days: number) => (days === 0 ? "Today" : days > 0 ? `${dayCount(days)} left` : `${dayCount(-days)} overdue`);

/** The button at a goal's end, only an icon: ``says`` what it does in a bubble. ``cheer``: it celebrates. */
function RowButton({ name, says, cheer = false, disabled, onClick, children }: {
  name: string;
  says: string;
  cheer?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const { target, bubble, show, hide } = useBubble<HTMLButtonElement>();
  return (
    <>
      <Button ref={target} variant="ghost" icon className={cx("goals__bin", cheer && "goals__bin--cheer")} aria-label={name} disabled={disabled} onClick={onClick}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
        {children}
      </Button>
      <span ref={bubble} className="hint__bubble" popover="manual" aria-hidden="true">{says}</span>
    </>
  );
}

/** The goals' skills over time, and where each goal is to be. */
function DayByDay({ goals, chosen }: { goals: Goals; chosen: string | null }) {
  const { history, done } = goals;
  const { dark } = useTheme();
  const reached = useMemo(() => new Set(done.map((g) => g.id)), [done]);
  const build = useCallback((t: ChartTheme) => goalsChart(history, t, { chosen, reached }), [history, chosen, reached]);
  const skills = [...new Map(history.map((h) => [h.skill, h.label]))];
  const inWords = [...goals.open, ...done]
    .filter((g) => history.some((h) => h.goal_id === g.id))
    .map((g) => `${g.label}, now ${goalNumber(g.current, g.unit, 2)}, goal ${goalWords(g.target, g.unit)} by ${dayWords(g.deadline)}`);
  return (
    <section className="card goals__days">
      <SectionHead title="Goal skills day by day" hint="Every dot is one day you played. The diamond is your goal, on the day you want to reach it." />
      <ChartPanel
        className="goals__panel"
        legend={
          <ul className="goals__legend">
            {skills.map(([key, label]) => (
              <li key={key}><i className="goals__dot" style={dotColor(key, dark)} />{label}</li>
            ))}
            <li><i className="goals__diamond" />Goal</li>
          </ul>
        }
      >
        <Chart build={build} height={480} label={`Goal skills day by day. ${inWords.join(". ")}.`} />
      </ChartPanel>
      <p className="goals__text">
        A dot counts that day and the 6 days before it, so it can be far above or below your level. Your goal counts the level from all your replays, so it moves slower than these lines.
      </p>
    </section>
  );
}

const WEAK = 45; // the score up to which the server (and the Overview) counts a skill as weak

function Plan({ goals, onMade }: { goals: Goals; onMade: () => void }) {
  const plan = useAddPlan();
  const { suggested, weak_without_goal: weak, skills } = goals;
  const rows = new Set(suggested.map((s) => s.skill));
  // a skill in a row below shows its level there
  const names = weak.map((s) => (rows.has(s.key) ? s.label : `${s.label} (${goalWords(s.value, s.unit, 2)})`));
  return (
    <section className="card">
      <div>
        <SectionHead title="A 4-week plan" hint="Makes a goal, 4 weeks from now, for up to 3 skills that are still below your level, the weakest first." />
        <p className="goals__text">
          {weak.length
            ? `Still below your level and without a goal: ${listWords(names)}.`
            : !skills.length
              ? "It needs measured skills. Analyse more plays first."
              : skills.some((s) => s.score <= WEAK)
                ? "Every skill below your level already has a goal."
                : "No skill is clearly below your level now."}
        </p>
      </div>
      {suggested.length > 0 && (
        <div className="goals__plan">
          <ul>
            {suggested.map((s) => (
              <li key={s.skill}>
                <span>{s.label}</span> <span><GoalValue value={s.current} unit={s.unit} digits={2} /></span> <small>to</small> <span><GoalValue value={s.target} unit={s.unit} /></span>
              </li>
            ))}
          </ul>
          <Button variant="white" disabled={plan.isPending} onClick={() => plan.mutate(undefined, { onSuccess: onMade })}>Make this plan</Button>
        </div>
      )}
      {plan.isError && <Alert tone="bad">{plan.error.message}</Alert>}
    </section>
  );
}
