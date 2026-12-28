import { useState, type CSSProperties } from "react";
import { Link } from "react-router";

import type { Schemas } from "../api/client";
import { useMeta, useOverview, useProgress, useProgressPlayers, useSettings } from "../api/queries";
import { niceMax } from "../charts/base";
import { LevelByHand } from "../components/LevelByHand";
import { LevelHill } from "../components/LevelHill";
import { SkillBars } from "../components/SkillBars";
import { StarPicker } from "../components/StarPicker";
import { cx } from "../lib/cx";
import { setFocusSkill, useFocusSkill } from "../lib/focusSkill";
import { fmt, isoDay, pct } from "../lib/format";
import { countsNothingFrom, mapWeight } from "../lib/levelWeight";
import { missCause, shareWords } from "../lib/missCauses";
import { PRACTISABLE, type PractiseSkill, practiseUrl } from "../lib/practise";
import { ENOUGH_PLAYS, sinceLast, sinceLastText } from "../lib/sinceLast";
import { focusReason, focusRow, SCORE_SCALE, scoreRows, sentence, type SkillRow, starRows, starScale } from "../lib/skillRows";
import { pickTarget, starLabel, targetOptions } from "../lib/starCompare";
import { Alert, ButtonLink, ChartPanel, Hint, IconStar, Numbers, Page, QueryView, SectionHead, Skeleton, Stat, Trail } from "../shared";

type Overview = Schemas["Overview"];

/** What should I work on now? */
export default function OverviewPage() {
  const q = useOverview();
  return (
    <Page title="Overview">
      <QueryView query={q} tiles={6}>
        {(ov) => <OverviewBody ov={ov} />}
      </QueryView>
    </Page>
  );
}

function OverviewBody({ ov }: { ov: Overview }) {
  const meta = useMeta();
  const picked = useFocusSkill();
  const [pickedStars, setPickedStars] = useState<number | null>(null);
  const inStars = ov.engine === "irt";
  const target = pickTarget(ov.compare, pickedStars);
  const comfort = ov.compare.comfort ?? null;
  const measurable = inStars || (target !== null && comfort !== null);
  const rows = inStars ? starRows(ov.skills, meta.data?.skills) : target && comfort !== null ? scoreRows(ov.skills, target, comfort, meta.data?.skills) : [];
  const scale = inStars ? starScale(rows, ov.level.stars) : SCORE_SCALE;
  const focus = focusRow(rows, picked);
  const against = target ? starLabel(target.stars).replace("★", "") : "";
  const maps = <>{against}<IconStar /> maps</>;

  return (
    <div className="overview">
      <section className="card overview__skills">
        <SectionHead
          title="Current skill level"
          hint={
            inStars
              ? "The map SR each skill still holds up on. The white line is your level. Green skills are above it, blue ones are below it and worth working on."
              : "How well each skill does on maps of the star rating you pick, from 0 to 100. The white line is what those maps ask for. Green skills are above it, blue ones are below it and worth working on."
          }
          actions={
            <p className="overview__engine">
              Measured with <Link to="/settings" className="engine-badge">{ov.engine_label}</Link>
              <Hint text="There are two ways to measure your skills: Star Levels and Comfort Score. The link opens Settings, where you can change it." />
            </p>
          }
        />
        {!measurable ? (
          <Alert>Your comfort level isn't known yet: analyse at least 3 recent maps you finished cleanly.</Alert>
        ) : (
          <>
            {!inStars && target && (
              <div className="overview__against">
                <p>Rate my skills against</p>
                <StarPicker label="Star rating to compare with" options={targetOptions(ov.compare)} value={target.stars} onChange={setPickedStars} />
              </div>
            )}
            <SkillBars
              rows={rows}
              scale={scale}
              inStars={inStars}
              chosen={focus?.key}
              onChoose={setFocusSkill}
              levelLabel={inStars ? <>Your level, {ov.level.stars?.toFixed(2)}<IconStar /></> : <>What {maps} ask for</>}
              axis={inStars ? "Map SR each skill holds up on" : "Score, 0 to 100"}
              label={inStars ? `Your skills. Your level is ${fmt(ov.level.stars, 2)} SR` : `Your skills on ${against} SR maps`}
            />
            <p className="overview__note">
              <span>Click a skill to make it your focus.</span>{" "}
              {!inStars ? <>Green is above what {maps} ask for, blue is below. The 50 is an estimate.</> : scale.level !== null && "Green is above your level, blue is below."}
              {ov.sliders_scored && inStars &&
                " The Sliders score counts how hard the sliders are that you follow to the end: speed, length, shape, speed changes and how soon the next note comes."}
            </p>
            <Limits rows={rows} digits={scale.digits} inStars={inStars} />
          </>
        )}
      </section>
      {focus && (
        <div className="overview__side">
          <FocusNow row={focus} reason={focusReason(focus, rows, scale, inStars ? "SR" : "points", inStars ? "your level" : `what ${against} SR maps ask for`)} digits={scale.digits} inStars={inStars} />
          <SinceLast row={focus} inStars={inStars} />
        </div>
      )}
      <YourLevel ov={ov} />
      <WhyYouMiss ov={ov} />
      <p className="overview__check">
        {ov.sim_agreement === null
          ? "Data check: these replays don't store their results, so the re-simulation couldn't be cross-checked."
          : `Data check: re-simulated judgements match the replays exactly on ${pct(ov.sim_exact_share, 0)} of replays (${pct(ov.sim_agreement)} of all judgements).`}
      </p>
    </div>
  );
}

/** What to play to measure a skill, or to find its limit. */
function Limits({ rows, digits, inStars }: { rows: SkillRow[]; digits: number; inStars: boolean }) {
  const open = rows.filter((r) => r.atLeast || (r.value === null && r.needs));
  if (!open.length) return null;
  return (
    <ul className="overview__limits">
      {open.map((r) => (
        <li key={r.key}>
          <span>{r.label}:</span>{" "}
          {r.value === null ? "not measured yet." : `${r.value.toFixed(digits)}${inStars ? " SR" : ""}+, limit not found yet.`}{" "}
          {sentence(r.needs ?? "Play harder maps with plenty of it to find it")}
        </li>
      ))}
    </ul>
  );
}

function FocusNow({ row, reason, digits, inStars }: { row: SkillRow; reason: string; digits: number; inStars: boolean }) {
  return (
    <section className="card focus-now">
      <SectionHead title="Your focus now" hint="It starts with your weakest skill. Click another skill in the chart to focus on that one." />
      <p className="focus-now__skill">
        <span>{row.label}</span>{" "}
        {row.value !== null && <span className="focus-now__value">{row.value.toFixed(digits)}{row.atLeast && "+"}{inStars && " SR"}</span>}
      </p>
      <p className="focus-now__why" role="status">{reason}</p>
      {PRACTISABLE.has(row.key) && (
        <p className="focus-now__do">
          <ButtonLink variant="primary" to={practiseUrl({ skill: row.key as PractiseSkill })}>Practise this</ButtonLink>
        </p>
      )}
    </section>
  );
}

/** The skill's last two weeks with a value, as Progress shows them first: the analysed replays of the last year. */
function SinceLast({ row, inStars }: { row: SkillRow; inStars: boolean }) {
  const settings = useSettings();
  const players = useProgressPlayers();
  const names = players.data ?? [];
  const pref = settings.data?.player;
  const player = pref && names.some((n) => n.name === pref) ? pref : names[0]?.name;
  const q = useProgress({ player, period: "week", since: isoDay(-365), replays: "analysed" }, names.length > 0);
  const pending = players.isPending || (names.length > 0 && q.isPending);
  const digits = inStars ? 1 : 0;
  const change = q.data ? sinceLast(q.data.rows, row.key, inStars) : null;
  return (
    <section className="card since-last">
      <SectionHead title="Since last time" hint={`Compares the skill in focus before and after. It needs about ${ENOUGH_PLAYS} new plays.`} />
      {pending ? (
        <Skeleton height={120} />
      ) : !change ? (
        <p className="since-last__text">Play about {ENOUGH_PLAYS} more maps to see a change.</p>
      ) : (
        <>
          <p className="since-last__text">{sinceLastText(row.label, change, digits, inStars ? "SR" : "points")}</p>
          <div className="since-last__change">
            <Point value={change.was.toFixed(digits)} day={change.from} />
            <Trail />
            <Point value={change.now.toFixed(digits)} day={change.to} now />
          </div>
          <p>
            <ButtonLink to="/progress" onClick={() => setFocusSkill(row.key)}>See the change</ButtonLink>
          </p>
        </>
      )}
    </section>
  );
}

function Point({ value, day, now = false }: { value: string; day: string; now?: boolean }) {
  return (
    <div className={cx("since-last__point", now && "since-last__point--now")}>
      <span>{value}</span>
      <small>{day}</small>
    </div>
  );
}

function YourLevel({ ov }: { ov: Overview }) {
  const lv = ov.level;
  const k = ov.kpis;
  const inStars = ov.engine === "irt";
  const level = lv.stars;
  const sr = (off: number) => ((level ?? 0) + off).toFixed(1);
  const nothing = level === null ? 0 : countsNothingFrom(level, lv.band, lv.sigma);
  const share = (off: number) => pct(mapWeight(off, lv.band, lv.sigma), 0);
  return (
    <section className="card overview__level">
      <SectionHead
        title="Your level"
        hint={
          inStars
            ? "Star Levels measures each skill against the maps themselves, so your level is not set by hand. To set it, switch to Comfort Score in Settings."
            : "The star rating your numbers are measured around. If it's off (e.g. you only played easy maps lately), set it by hand."
        }
      />
      <Numbers spread>
        <Stat label="Level" value={level === null ? "Unknown" : `${level.toFixed(2)} SR`} />
        <Stat label="Comfort level" value={fmt(k.comfort_stars, 1, " SR")}
          hint="The SR you play with few misses. It takes the maps and mods you finished recently with at most 2 head misses per 100 notes. Three out of four of them are at or below this SR (75th percentile). Needs at least 3." />
        <Stat label="Accuracy" value={pct(k.accuracy)} />
        <Stat label="Misses / 100 notes" value={fmt(k.misses_per_100, 1)} />
        <Stat label="Play time" value={fmt(k.play_minutes, 0, " min")} />
      </Numbers>
      {level === null ? (
        <p className="overview__text">Your level isn't known: there are no star ratings in these replays, so every play counts fully.</p>
      ) : (
        <>
          <ChartPanel className="overview__panel">
            <h3>How much each map counts towards your skills</h3>
            <LevelHill level={level} info={lv} />
          </ChartPanel>
          <div className="overview__text">
            <p>
              Maps close to your level say the most about you. <span>From {sr(-lv.band)} to {sr(lv.band)} SR a map counts fully.</span> The further it is from
              that, harder or easier, the less it counts: {share(1)} at {sr(1)} SR, {share(1.5)} at {sr(1.5)} SR, and almost nothing from {nothing} SR.
            </p>
            <p>
              An easy warm-up or a {nothing} SR map for fun doesn't change your numbers. Added up, your {lv.replays} replays count as{" "}
              {fmt(lv.weighted_replays, 1)} full ones.{!lv.override && ` Your level comes from your ${lv.recent_n} newest replays, last 30 days.`}
            </p>
            {!inStars && <LevelByHand level={lv} />}
          </div>
        </>
      )}
    </section>
  );
}

function WhyYouMiss({ ov }: { ov: Overview }) {
  const meta = useMeta();
  const causes = [...ov.miss_causes].sort((a, b) => b.share - a.share);
  const top = causes[0];
  const main = top && missCause(top.cause);
  const split = ov.aim_split;
  const max = niceMax(top ? top.share * 100 : 0, 10, 1.18, 100);
  const about = (key: string) => meta.data?.miss_causes.find((m) => m.key === key)?.description;
  const times = (v: number) => `${v.toFixed(1)}x expected`;
  return (
    <section className="card overview__misses">
      <SectionHead
        title="Why you miss"
        hint="What went wrong at each miss, as a share of all your misses."
        actions={main?.skill && <ButtonLink to={practiseUrl({ skill: main.skill })}>{main.practise}</ButtonLink>}
      />
      {!top || !main ? (
        <p className="overview__text">No misses in these replays.</p>
      ) : (
        <>
          <Numbers>
            <Stat label="Biggest reason" value={`${main.short}, ${pct(top.share, 0)}`} />
            {split && <Stat label="Normal-speed jumps and notes" value={times(split.normal_ratio)} />}
            {split && <Stat label="Fast patterns" value={times(split.fast_ratio)} />}
          </Numbers>
          <ChartPanel className="overview__panel">
            <h3>What went wrong, in % of your misses</h3>
            <ul className="miss-bars">
              {causes.map((c) => {
                const width = { "--at": `${((c.share * 100) / max) * 100}%` } as CSSProperties;
                return (
                  <li key={c.cause}>
                    <Hint text={`${about(c.cause) ?? missCause(c.cause).label} ${c.misses} misses (unweighted).`}>{missCause(c.cause).label}</Hint>
                    <span className="miss-bars__track">
                      <i style={width} />
                      <b>{pct(c.share, 0)}</b>
                    </span>
                  </li>
                );
              })}
            </ul>
          </ChartPanel>
          <div className="overview__text">
            <p>
              <span>{shareWords(top.share)} of your misses are {main.are}</span>
              {main.more}.
            </p>
            {split && <p>1.0x expected means you miss as often as the difficulty predicts for your level. Above that you miss more, below it less.</p>}
          </div>
        </>
      )}
    </section>
  );
}
