import type { ReactNode } from "react";
import { Link } from "react-router";

import { useAnalysisStatus, useMeta, useOverview } from "../api/queries";
import { useHasAnalysis } from "../lib/analysed";
import { int } from "../lib/format";
import { extremes, SCORE_SCALE, type SkillRow } from "../lib/skillRows";
import { overviewRows } from "../lib/weakest";
import { TipCards } from "../pages/TipsPage";
import { IconStar, SectionHead, Skeleton, Step, Steps } from "../shared";

/** A skill asked for by a Practise button (another page's, or a tip's), and the weak spot it is for. */
export interface Asked {
  skill: string;
  focus: string | null;
}

/** Practice, the same for each of its tabs: the skill suggested beside Get the maps into osu!, what the maps are for,
 * the plan, and the other tips. */
export function PracticeFrame({ tabs, asked = null, send, form, onPractise, children }: {
  tabs: ReactNode;
  asked?: Asked | null;
  /** Get the maps into osu! */
  send: ReactNode;
  /** the tab's choices */
  form: ReactNode;
  /** a tip's Practise button: the plan for this skill */
  onPractise: (skill: string) => void;
  /** the plan, or the tab's results */
  children: ReactNode;
}) {
  return (
    <div className="practice">
      <Suggestion asked={asked} />
      {send}
      <section className="card practice__choose">
        <SectionHead title="Or choose what the maps are for" />
        {tabs}
        {form}
      </section>
      <div className="practice__plan">{children}</div>
      <TipCards onPractise={onPractise} />
    </div>
  );
}

/** The weakest skill, or the one a Practise button asked for, and why. */
function Suggestion({ asked }: { asked: Asked | null }) {
  const status = useAnalysisStatus();
  const analysed = useHasAnalysis();
  const replays = status.data?.profile_replays;
  const based = !status.isPending && (
    <p className="practice__based">
      {replays ? `Based on ${int(replays)} ${replays === 1 ? "replay" : "replays"}. ` : ""}
      <Link to="/replays">{analysed ? "Manage replays" : "Analyse your replays"}</Link>
    </p>
  );
  return (
    <section className="card practice__why">
      {analysed ? <Weakest asked={asked}>{based}</Weakest> : (
        <>
          <SectionHead title="We suggest to practice your weakest skillset" hint={HINT} />
          <div className="card__body">
            {status.isPending ? <Skeleton height={56} /> : <p className="practice__reason">Your replays are not analysed yet, so your weakest skill is not known.</p>}
            {based}
          </div>
        </>
      )}
    </section>
  );
}

const HINT = "Your weakest skill, the same one as on Overview.";

/** ``children``: the line under it, what it is based on. */
function Weakest({ asked, children }: { asked: Asked | null; children: ReactNode }) {
  const q = useOverview();
  const help = useMeta().data?.skills;
  const ov = q.data;
  const inStars = ov?.engine === "irt";
  const rows = ov ? overviewRows(ov, help) : [];
  const found = extremes(rows);
  const digits = inStars ? 1 : SCORE_SCALE.digits;
  const row = asked ? rows.find((r) => r.key === asked.skill) : found?.worst;
  const other = asked && asked.skill !== found?.worst.key;
  return (
    <>
      {other ? (
        <SectionHead title="Practise this skill" hint="The skill of the Practise button you clicked. Your weakest one is on Overview." />
      ) : (
        <SectionHead title="We suggest to practice your weakest skillset" hint={HINT} />
      )}
      <div className="card__body">
        {row ? (
          <>
            <p className="practice__skill">
              <span>{row.label}</span>{" "}
              {row.value !== null && (
                <span className="practice__value">{row.value.toFixed(digits)}{row.atLeast && "+"}{inStars ? <IconStar /> : " of 100"}</span>
              )}
            </p>
            {asked?.focus && <p className="practice__reason">{spot(asked.focus)}</p>}
            <p className="practice__reason">{why(row, found, digits, inStars)}</p>
          </>
        ) : q.isPending ? (
          <Skeleton height={56} />
        ) : !ov ? (
          <p className="practice__reason">Your skills could not be loaded. {q.error?.message}</p>
        ) : (
          <p className="practice__reason">Not enough is measured yet to tell your weakest skill. Play and analyse more maps, or choose a skill below.</p>
        )}
        {children}
      </div>
    </>
  );
}

/** "3.6 stars below Sliders, your strongest skill." */
function why(row: SkillRow, found: { best: SkillRow; worst: SkillRow } | null, digits: number, inStars: boolean): string {
  if (row.value === null) return "This skill is not measured yet.";
  if (row.atLeast || !found) return "Its limit is not found yet.";
  if (row.key === found.best.key) return "Your strongest skill.";
  const gap = Number(found.best.value!.toFixed(digits)) - Number(row.value.toFixed(digits)); // between the numbers as shown
  return `${gap.toFixed(digits)} ${inStars ? "stars" : "points"} below ${found.best.label}, your strongest skill.`;
}

/** The weak spot's name as a sentence: "streams at 140–180 BPM" → "Streams at 140 to 180 BPM." */
function spot(focus: string): string {
  const text = focus.replace(/(\d)–(\d)/g, "$1 to $2");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** One step of the plan: its heading, one line on what to do, and its maps. */
export function PlanStep({ title, hint, text, actions, children }: {
  title: ReactNode;
  hint?: string;
  text?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="card plan-step">
      <SectionHead title={title} hint={hint} actions={actions} />
      {text && <p className="plan-step__text">{text}</p>}
      {children}
    </section>
  );
}

/** What stands in the plan's place until there is one. */
export function NoPlanYet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Steps>
      <Step n="?" last>
        <PlanStep title={title} text={children} />
      </Step>
    </Steps>
  );
}
