import { type ReactNode, useCallback, useMemo, useState } from "react";

import { isApiError, type Schemas } from "../api/client";
import { useMeta, useProgress, useProgressPlayers, useProgressPlays, useSettings } from "../api/queries";
import { Chart } from "../charts/Chart";
import type { ChartTheme } from "../charts/palette";
import { starsChart } from "../charts/progress";
import { Change } from "../components/Change";
import { PeriodPlays } from "../components/PeriodPlays";
import { PlayCalendar } from "../components/PlayCalendar";
import { SkillTrends } from "../components/SkillTrends";
import { cx } from "../lib/cx";
import { setFocusSkill, useFocusSkill } from "../lib/focusSkill";
import { fmt, int, isNum, isoDay, NONE, pct, shortLabel, signed } from "../lib/format";
import { calendarSentence, playStats } from "../lib/playCalendar";
import { ends, follows, isCurrent, type Period, periodDays, periodLabel, periodStart, startLabel, timeline } from "../lib/progressTime";
import { moversSentence, skillTrends, trendSentence, weakestNow } from "../lib/skillTrends";
import {
  Button, ButtonLink, Card, ChartPanel, DateRangePicker, EmptyState, ErrorCard, Field, IconStar, IconTrend, LoadingPage, Numbers, Page, SectionHead,
  Segmented, Select, Skeleton, Stat,
} from "../shared";

type Progress = Schemas["ProgressOut"];
type PRow = Schemas["PeriodRow"];
type Replays = Progress["replays"];

const NAMES: Record<Period, { now: string; newest: string }> = {
  month: { now: "This month", newest: "Newest month" },
  week: { now: "This week", newest: "Newest week" },
  day: { now: "Today", newest: "Newest day" },
};

/** Did it help? */
export default function ProgressPage() {
  const settings = useSettings();
  const players = useProgressPlayers();
  const [player, setPlayer] = useState<string | undefined>(undefined);
  // weeks: the last year a timeline of ~50 points, not ~12
  const [period, setPeriod] = useState<Period>("week");
  // the last year, as the analysis takes (Dates: any range, or all of the history saved)
  const [since, setSince] = useState<string | undefined>(() => isoDay(-365));
  const [until, setUntil] = useState<string | undefined>(undefined);
  const [replays, setReplays] = useState<Replays>("analysed");
  const names = players.data ?? [];
  const pref = settings.data?.player;
  const chosen = player ?? (pref && names.some((n) => n.name === pref) ? pref : names[0]?.name);
  const q = useProgress({ player: chosen, period, since, until, replays }, names.length > 0);
  // every day played: the days that can be picked, and the calendar of the last year
  const days = useProgress({ player: chosen, period: "day", replays }, names.length > 0);
  const plays = useMemo(() => (days.data ? new Map(days.data.rows.map((r) => [r.key, r.plays])) : null), [days.data]);
  const played = useMemo(() => (plays ? new Set(plays.keys()) : undefined), [plays]);

  let body;
  if (players.isPending) body = <LoadingPage tiles={6} />;
  else if (players.error) body = <ErrorCard error={players.error} onRetry={() => void players.refetch()} />;
  else if (!names.length || isApiError(q.error, "no_history"))
    body = (
      <Card>
        <EmptyState
          icon={<IconTrend />}
          title="Nothing saved yet"
          action={
            <ButtonLink variant="primary" to="/replays">
              Go to Replays
            </ButtonLink>
          }
        >
          Analyse your replays on the Replays page. Choose All there once to fill in your older months.
        </EmptyState>
      </Card>
    );
  else
    body = (
      <>
        <div className="progress-filters">
          <Field label="Player">
            <Select value={chosen ?? ""} onChange={(e) => setPlayer(e.target.value)}>
              {names.map((n) => (
                <option key={n.name} value={n.name}>
                  {n.name || "(no name)"}, {int(n.plays)} {n.plays === 1 ? "play" : "plays"} saved
                </option>
              ))}
            </Select>
          </Field>
          {isNum(q.data?.analysed_plays) && (
            <Field label="Replays">
              <Segmented
                label="Replays"
                value={q.data.replays}
                onChange={setReplays}
                options={[
                  { value: "analysed", label: `Analysed, ${int(q.data.analysed_plays)}` },
                  { value: "all", label: "All saved" },
                ]}
              />
            </Field>
          )}
          <Field label="Group by">
            <Segmented
              label="Group by"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "month", label: "Month" },
                { value: "week", label: "Week" },
                { value: "day", label: "Day" },
              ]}
            />
          </Field>
          <Field label="Dates">
            <DateRangePicker
              label="Dates"
              value={since || until ? { from: since ?? q.data?.first_day ?? isoDay(), to: until ?? isoDay() } : null}
              onChange={(r) => { setSince(r?.from); setUntil(r?.to ?? undefined); }}
              played={played}
              span={[q.data?.first_day ?? isoDay(), isoDay()]}
            />
          </Field>
        </div>
        {q.isPending ? (
          <LoadingPage tiles={6} />
        ) : q.error ? (
          <ErrorCard error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.rows.length ? (
          <ProgressBody data={q.data} plays={plays} stale={q.isPlaceholderData} />
        ) : (
          <Card>
            <EmptyState icon={<IconTrend />} title="No plays saved in these dates">Pick other dates, or clear them to see every play.</EmptyState>
          </Card>
        )}
      </>
    );

  return <Page title="Progress">{body}</Page>;
}

/** ``stale``: other filters were picked and their numbers are on the way. */
function ProgressBody({ data, plays, stale }: { data: Progress; plays: Map<string, number> | null; stale: boolean }) {
  const today = useMemo(() => new Date(), []);
  const { rows, period } = data;
  return (
    <div className={cx("progress-page", stale && "progress-page--stale")} aria-busy={stale}>
      <Newest rows={rows} period={period} today={today} />
      <Skills data={data} today={today} />
      <StarRating rows={rows} period={period} today={today} />
      <WhenYouPlayed plays={plays} today={today} />
      <Plays data={data} today={today} />
    </div>
  );
}

/** The newest period's numbers and how each changed since the one before. */
function Newest({ rows, period, today }: { rows: PRow[]; period: Period; today: Date }) {
  const last = rows[rows.length - 1];
  const prev = rows.length > 1 ? rows[rows.length - 2] : undefined;
  const change = (key: keyof PRow, digits: number, scale = 1) => {
    const [a, b] = [last[key], prev?.[key]];
    if (!isNum(a) || !isNum(b)) return null;
    const text = fmt(Math.abs(a - b) * scale, digits);
    return <Change value={a - b} text={text} small={Number(text) === 0} />;
  };
  const sr = (v: number | null) => (v === null ? NONE : <>{v.toFixed(2)}<IconStar /></>);
  const before = prev && (follows(prev.key, last.key, period) ? `the ${period} before` : periodDays(prev.key, today));
  return (
    <section className="card progress-page__wide progress-now">
      <div>
        <SectionHead title={NAMES[period][isCurrent(last.key, period, today) ? "now" : "newest"]}
          hint={`The newest ${period} in your dates. Each number shows how much it changed since the ${period} before.`} />
        <p className="progress-now__when">
          {periodDays(last.key, today)}{before ? `, compared with ${before}.` : "."}
          {last.few_plays && ` Only a few plays that ${period}, so the numbers are rough.`}
        </p>
      </div>
      <div className="progress-now__numbers">
        <Stat label="Comfort level" value={sr(last.comfort_stars)} note={change("comfort_stars", 2)}
          hint={`The SR you play with few misses, from the plays of this ${period}. Three out of four of your clean, finished plays (at most 2 misses per 100 notes) are at or below it.`} />
        <Stat label="Hardest clean pass" value={sr(last.max_stars_passed)} note={change("max_stars_passed", 2)}
          valueHint={last.max_stars_passed_map ?? undefined}
          hint="The hardest map you passed with few misses: at most 5 per 100 notes." />
        <Stat label="Plays" value={int(last.plays)} note={change("plays", 0)} />
        <Stat label="New maps" value={int(last.new_maps)} note={change("new_maps", 0)} hint="Maps you had not played before." />
        <Stat label="Accuracy" value={pct(last.accuracy, 2)} note={change("accuracy", 2, 100)} />
        <Stat label="Play time" value={fmt(last.minutes, 0, " min")} note={change("minutes", 0)} />
      </div>
    </section>
  );
}

/** Every skill over time; it opens with the skill in focus from the Overview, or the weakest one now. */
function Skills({ data, today }: { data: Progress; today: Date }) {
  const { rows, period, skill_reference_stars: reference, replays } = data;
  const inStars = data.unit === "stars";
  const meta = useMeta();
  const focus = useFocusSkill();
  const skills = useMemo(() => (meta.data?.skills ?? []).map((s) => ({ key: s.key, label: shortLabel(s.label) })), [meta.data]);
  const trends = useMemo(() => skillTrends(rows, period, skills, inStars), [rows, period, skills, inStars]);
  const chosen = trends.find((t) => t.key === focus) ?? weakestNow(trends);
  const title = `Skills by ${period}`;
  const measure = inStars
    ? `The star rating each skill holds up on, ${period} by ${period}.`
    : `How well you did each skill, ${period} by ${period}, from 0 to 100. 50 is what maps at ${replays === "analysed" ? "the Overview's" : "your"} comfort level${reference !== null ? ` (${fmt(reference, 1)} SR)` : ""} ask for.`;
  return (
    <section className="card progress-page__wide">
      <SectionHead title={title}
        hint={`${measure} All rows use the same scale. Dashed lines skip ${period}s without plays. It opens with your focus from Overview. Click another skill to look at that one.`} />
      {meta.isPending ? (
        <Skeleton height={400} />
      ) : chosen ? (
        <>
          <SkillTrends trends={trends} period={period} inStars={inStars} chosen={chosen.key} onChoose={setFocusSkill} label={title} today={today} />
          <p className="progress-page__note">
            <span role="status">{trendSentence(chosen, rows, period, inStars, today)}</span>{" "}
            {moversSentence(trends, inStars) ?? `Skill levels need 5 or more plays in a ${period}. Play more, or group by a shorter time.`}{" "}
            {trends.length > 1 && "Click a skill to look at it."}
          </p>
        </>
      ) : (
        <EmptyState title={inStars ? "No star levels yet" : "No skill scores yet"}>
          {inStars
            ? `Star levels need 5 or more plays in a ${period}. They are worked out when your replays are analysed: analyse them again on the Replays page to fit every ${period}.`
            : `Skill scores need 5 or more plays in a ${period}, with 3 or more different maps for a skill. Scores saved by an earlier version aren't shown: analyse your replays again on the Replays page to rate every ${period}.`}
        </EmptyState>
      )}
    </section>
  );
}

const LINES = [
  { key: "comfort_stars", label: "Comfort level" },
  { key: "max_stars_passed", label: "Hardest clean pass" },
] as const;

function StarRating({ rows, period, today }: { rows: PRow[]; period: Period; today: Date }) {
  const build = useCallback((t: ChartTheme) => starsChart(rows, period, t, today), [rows, period, today]);
  const solid = rows.filter((r) => !r.few_plays);
  const shown = rows.some((r) => r.comfort_stars !== null || r.max_stars_passed !== null);
  return (
    <section className="card progress-page__half progress-stars">
      <SectionHead title={`Star rating by ${period}`} hint="How hard the maps are that you play well, and the hardest one you passed cleanly." />
      <Numbers>
        {LINES.map(({ key, label }) => {
          // from the first period with enough plays: one with a play or two says little
          const points = timeline(solid, period, (r) => r[key]);
          const e = ends(points);
          const now = rows.findLast((r) => r[key] !== null)?.[key] ?? null;
          return (
            <Stat key={key} label={e ? `${label}, since ${startLabel(new Date(points[0][0]), period, today)}` : label}
              value={e ? <>{signed(e.last - e.first, 2)}<IconStar /></> : now === null ? NONE : <>{now.toFixed(2)}<IconStar /></>} />
          );
        })}
      </Numbers>
      <ChartPanel className="progress-page__panel">
        <h3>Star rating of each {period}</h3>
        {shown ? <Chart build={build} height={184} label={chartLabel(rows, period)} /> : <EmptyState title="No clean passes yet" />}
      </ChartPanel>
      <p className="progress-page__text">
        <ComfortSentence rows={rows} period={period} today={today} />
      </p>
    </section>
  );
}

/** The chart in words, for screen readers. */
function chartLabel(rows: PRow[], period: Period): string {
  const went = (key: "comfort_stars" | "max_stars_passed") => rows.flatMap((r) => (r[key] === null ? [] : [r[key].toFixed(2)])).join(", ") || "not known";
  return `Star rating by ${period}. Comfort level: ${went("comfort_stars")}. Hardest clean pass: ${went("max_stars_passed")}.`;
}

/** How the comfort level moved over the periods shown, from the first with enough plays. */
function ComfortSentence({ rows, period, today }: { rows: PRow[]; period: Period; today: Date }) {
  const latest = rows.findLast((r) => r.comfort_stars !== null);
  if (!latest) return "No comfort level yet: it needs a few clean, finished plays.";
  const solid = rows.filter((r) => !r.few_plays && r.comfort_stars !== null);
  const e = ends(timeline(solid, period, (r) => r.comfort_stars));
  const now = solid[solid.length - 1] ?? latest;
  // the latest period, when it rests on a play or two, is said apart: the change is up to the latest solid one
  const rough = latest !== now && ` ${NAMES[period][isCurrent(latest.key, period, today) ? "now" : "newest"]}: ${latest.comfort_stars!.toFixed(2)} SR from ${latest.plays} ${latest.plays === 1 ? "play" : "plays"}, so it is rough.`;
  const gaps = timeline(rows, period, (r) => r.comfort_stars).some((p) => p[1] === null) && ` Dashed lines skip ${period}s without plays.`;
  if (!e) return <><span>Your comfort level is {now.comfort_stars!.toFixed(2)} SR.</span> Play more {period}s to see where it goes.{gaps}{rough}</>;
  const d = e.last - e.first;
  const moved = Math.abs(d) < 0.1 ? "held steady" : `${d > 0 ? "rose" : "fell"} by ${Math.abs(d).toFixed(2)} stars`;
  return <><span>Your comfort level {moved}</span> since {periodLabel(solid[0].key, today)}.{gaps}{rough}</>;
}

function WhenYouPlayed({ plays, today }: { plays: Map<string, number> | null; today: Date }) {
  const st = useMemo(() => (plays ? playStats(plays, today) : null), [plays, today]);
  const days = (n: number | undefined) => (n === undefined ? NONE : `${n} ${n === 1 ? "day" : "days"}`);
  return (
    <section className="card progress-page__half">
      <SectionHead title="When you played" hint="Every square is one day. The brighter it is, the more you played." />
      <Numbers>
        <Stat label="Played in the last year" value={days(st?.lastYear)} />
        <Stat label="In the last 30 days" value={days(st?.lastMonth)} />
        <Stat label="Longest break" value={st?.longestBreak ? days(st.longestBreak) : NONE} />
      </Numbers>
      <ChartPanel className="progress-page__panel">
        <h3>Your last year, day by day</h3>
        {plays ? <PlayCalendar plays={plays} today={today} /> : <Skeleton height={160} />}
      </ChartPanel>
      <p className="progress-page__text">{st && calendarSentence(st, today)}</p>
    </section>
  );
}

function Plays({ data, today }: { data: Progress; today: Date }) {
  const { rows, period, player, replays } = data;
  const newestFirst = useMemo(() => [...rows].reverse().filter((r) => periodStart(r.key)), [rows]);
  const [picked, setPicked] = useState<string | null>(null);
  const key = newestFirst.find((r) => r.key === picked)?.key ?? newestFirst[0]?.key ?? null;
  const plays = useProgressPlays({ player, period, key, replays });
  const name = period[0].toUpperCase() + period.slice(1);
  const head = (buttons?: ReactNode) => (
    <SectionHead
      title={`Plays of one ${period}`}
      hint={`Pick a ${period} to see its plays. Click a play, then open it in Detailed Map Analysis.`}
      actions={
        <>
          <Field label={name}>
            <Select value={key ?? ""} onChange={(e) => setPicked(e.target.value)}>
              {newestFirst.map((r) => (
                <option key={r.key} value={r.key}>
                  {periodDays(r.key, today)}, {int(r.plays)} {r.plays === 1 ? "play" : "plays"}
                </option>
              ))}
            </Select>
          </Field>
          {buttons}
        </>
      }
    />
  );
  return (
    <section className="card progress-page__wide progress-plays">
      {plays.data?.length ? (
        <PeriodPlays key={`${player} ${replays} ${key}`} plays={plays.data} label="Plays" head={head} />
      ) : (
        <>
          {head()}
          {plays.isPending ? (
            <Skeleton height={320} />
          ) : plays.error ? (
            <EmptyState tone="warn" title="These plays couldn't be loaded" action={<Button onClick={() => void plays.refetch()}>Try again</Button>}>
              {plays.error.message}
            </EmptyState>
          ) : (
            <EmptyState title="No plays" />
          )}
        </>
      )}
    </section>
  );
}
