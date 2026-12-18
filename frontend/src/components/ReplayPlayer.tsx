/** The replay player of Detailed Map Analysis (#199): on the left the player's tablet, its area and the pen moving
 * in it; on the right the play on its map (with the player's osu! skin when one is chosen), the keys pressed, the
 * judgements so far and the hit errors, and a timeline with every miss, slider break and missed slider end (one press
 * jumps there), each hit's error, and the stretches with many 100s or 50s tinted.
 *
 * Playing draws straight onto the canvases every frame; the page itself (the clock, the counts) is updated a few times
 * a second, so the replay stays smooth on a slow computer. */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isBusy, type Schemas } from "../api/client";
import { useChooseSkin, useChosenSkin, usePlayback, useSetup, useSkins, useUploadSkin } from "../api/queries";
import { C, RESULT_COLORS, chartTheme } from "../charts/palette";
import { MISTAKE_KINDS, SPEEDS, nextMistake, playerClock, previousMistake, type Mistake, type Playback } from "../lib/replay";
import { TINT_100, TINT_50, accuracyZones, grade, judgements, statsAt, zoneTint } from "../lib/replayStats";
import { loadSkin, type LoadedSkin } from "../lib/skin";
import { setupNote, tabletView, type TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  FileButton,
  Hint,
  IconChevronLeft,
  IconChevronRight,
  IconExpand,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconShrink,
  Row,
  Segmented,
  Select,
  Spinner,
} from "../shared";
import { FRAME_H, FRAME_W, drawReplay, makeScene } from "./replayCanvas";
import { drawPen, tabletDrawing } from "./replayTablet";
import { TabletAreaCard } from "./TabletArea";

/** The play's map and result, for the band over the replay and its end. */
export interface About {
  map: string;
  stars?: number | null;
  mods?: string;
  client?: "stable" | "lazer" | null;
  combo?: number | null;
  mapCombo?: number | null;
}

/** What the two cards say around the replay: the right card's ``title``, ``hint`` and ``actions``, the play
 * (``about``), what goes under the tablet (``side``: picking a replay) and how to pick another (``onAnother``). */
export interface Around {
  title?: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  about?: About;
  side?: ReactNode;
  onAnother?: () => void;
}

/** The tablet and the replay ``path`` (null: none to watch, ``empty`` says why), loaded and played with the player's
 * setup (the pen on the tablet) and skin. */
export function ReplayView({ path, online = true, empty, ...around }: Around & { path: string | null; online?: boolean; empty?: ReactNode }) {
  const q = usePlayback(path, online);
  const setup = useSetup();
  const view = useMemo(() => (setup.data ? tabletView(setup.data) : null), [setup.data]);
  const note = view ? setupNote(view, setup.data) : "";
  const skin = useLoadedSkin();
  if (path && q.data) return <Player pb={q.data} view={view} note={note} skin={skin} skinPicker={<SkinPicker />} {...around} />;
  return (
    <Row joined>
      <TabletAreaCard view={view} note={note}>
        {around.side}
      </TabletAreaCard>
      <Card className="replay-card" title={around.title ?? "Replay"} hint={around.hint} actions={around.actions}>
        {!path ? (
          empty
        ) : q.error && !isBusy(q.error) ? (
          <Alert tone="bad">{q.error.message}</Alert>
        ) : (
          <EmptyState icon={<Spinner />} title="Loading the replay…">
            The notes, your cursor and every miss are read from the replay.
          </EmptyState>
        )}
      </Card>
    </Row>
  );
}

/** The chosen skin, its images loaded (null: osu! coach's own look, or while they load). */
function useLoadedSkin(): LoadedSkin | null {
  const chosen = useChosenSkin();
  const [loaded, setLoaded] = useState<LoadedSkin | null>(null);
  const info = chosen.data ?? null;
  useEffect(() => {
    let live = true;
    if (info) void loadSkin(info).then((s) => live && setLoaded(s));
    return () => {
      live = false;
    };
  }, [info]);
  return info && loaded?.ref === info.ref ? loaded : null;
}

const OWN_LOOK = "";
const SOURCE: Record<Schemas["SkinEntry"]["source"], string> = { stable: "osu!stable", lazer: "osu!lazer", file: "added" };
const SKIN_HELP =
  "The skins of osu!stable are listed by themselves. osu!lazer keeps its skins in its own database: export one there (Settings → Skin → Export) and it is listed here, or add any .osk file with +.";

/** Which skin the replays are drawn with: osu! coach's own look, a skin of osu!stable or one exported in osu!lazer
 * (imported when picked), or a skin file added here. */
function SkinPicker() {
  const list = useSkins();
  const choose = useChooseSkin();
  const upload = useUploadSkin();
  const busy = choose.isPending || upload.isPending;
  const error = choose.error ?? upload.error;
  const skins = list.data?.skins ?? [];
  return (
    <div className="replay__skin">
      <Select
        aria-label="Skin"
        title="Skin"
        className="replay__skin-select"
        value={list.data?.chosen ?? OWN_LOOK}
        disabled={busy || !list.data}
        onChange={(e) => choose.mutate(e.target.value || null)}
      >
        <option value={OWN_LOOK}>osu! coach skin</option>
        {skins.map((s) => (
          <option key={s.ref} value={s.ref}>
            {s.name} ({SOURCE[s.source]}
            {s.in_use ? ", in use" : ""})
          </option>
        ))}
      </Select>
      <FileButton icon variant="ghost" size="sm" accept=".osk" disabled={busy} onFile={(f) => upload.mutate(f)} aria-label="Add a skin file (.osk)" title="Add a skin file (.osk)">
        <IconPlus />
      </FileButton>
      <Hint text={SKIN_HELP} />
      {busy && <Spinner />}
      {error && <span className="replay__skin-error">{error.message}</span>}
    </div>
  );
}

const STEP_MS = 1000; // ← / → on the timeline: a second of the map
const PAGE_MS = 5000;
const UI_EVERY_MS = 120; // how often the page (clock, counts, position) follows the playing replay
const MAX_RATIO = 2; // the canvases' resolution at most twice the css pixels: enough, and light on a slow computer

/** Size ``c`` to ``w`` × ``h`` css px (no more than {@link MAX_RATIO} device pixels each); its context, ready. */
function fit(c: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  const ctx = c?.getContext("2d");
  if (!c || !ctx || w <= 0 || h <= 0) return null;
  const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
    c.width = Math.round(w * ratio);
    c.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

const pct = (v: number | null) => (v === null ? "–" : `${(v * 100).toFixed(2)}%`);

/** The player of one replay. ``view``: the player's tablet and area, or screen (null: not set up); ``note``: what the
 * tablet's drawing assumes; ``skin``: the skin to draw with (null: osu! coach's own look); ``skinPicker``: where the
 * skin is chosen. */
export function Player({ pb, view = null, note, skin = null, skinPicker, title, hint, actions, about, side, onAnother }: Around & {
  pb: Playback;
  view?: TabletView | null;
  note?: string;
  skin?: LoadedSkin | null;
  skinPicker?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pen = useRef<HTMLCanvasElement>(null);
  const strip = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const played = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const now = useRef(pb.start);
  const fieldW = useRef(0);
  const [time, setTime] = useState(pb.start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [width, setWidth] = useState(0);
  const [penSize, setPenSize] = useState("");
  const [full, setFull] = useState(false);
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);
  const font = useMemo(() => (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) || "sans-serif", []);
  const scene = useMemo(() => makeScene(pb, theme, font, skin), [pb, theme, font, skin]);
  const judged = useMemo(() => judgements(pb.notes), [pb]);
  const length = Math.max(1, pb.end - pb.start);
  const at = useCallback((t: number) => ((Math.min(pb.end, Math.max(pb.start, t)) - pb.start) / length) * 100, [pb, length]);

  /** Draw the moment ``t``: the playfield, the pen, and the timeline's position. */
  const paint = useCallback(
    (t: number) => {
      const w = fieldW.current;
      const ctx = fit(canvas.current, w, (w * FRAME_H) / FRAME_W);
      if (ctx) drawReplay(ctx, scene, t, w);
      const c = pen.current;
      if (view && c) {
        const pw = c.clientWidth;
        const ph = c.clientHeight;
        const pctx = fit(c, pw, ph);
        if (pctx) drawPen(pctx, view, tabletDrawing(view, pw), pb.frames, pb.rate, t, pw, ph, theme);
      }
      const p = `${at(t)}%`;
      if (played.current) played.current.style.width = p;
      if (thumb.current) thumb.current.style.left = p;
    },
    [scene, view, pb, theme, at],
  );

  const seek = useCallback(
    (t: number) => {
      const c = Math.min(pb.end, Math.max(pb.start, t));
      now.current = c;
      setTime(c);
    },
    [pb],
  );
  // a mistake pressed: the replay stops at its moment, so it can be looked at
  const jump = useCallback(
    (m: Mistake | undefined) => {
      if (!m) return;
      setPlaying(false);
      seek(m.time);
    },
    [seek],
  );
  // the marks are made once: the page updating while the replay plays doesn't make them again
  const marks = useMemo(
    () =>
      pb.mistakes.map((m, i) => (
        <button
          key={`${m.kind}-${m.time}-${i}`}
          type="button"
          tabIndex={-1}
          className={`replay__mark replay__mark--${m.kind}`}
          style={{ left: `${at(m.time)}%` }}
          aria-label={`${m.timestamp} ${m.label}`}
          title={`${m.timestamp} ${m.label}`}
          onClick={() => jump(m)}
        />
      )),
    [pb, at, jump],
  );

  // the canvases follow their boxes (and full screen): the playfield's width, the tablet drawing's size
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      fieldW.current = el.clientWidth;
      setWidth(el.clientWidth);
      setPenSize(pen.current ? `${pen.current.clientWidth}x${pen.current.clientHeight}` : "");
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (pen.current) ro.observe(pen.current);
    return () => ro.disconnect();
  }, [view]);

  useEffect(() => {
    const changed = () => setFull(!!root.current && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  // a still moment (a seek, a resize, another skin or theme): draw it once
  useEffect(() => {
    if (!playing) paint(now.current);
  }, [paint, playing, time, width, penSize]);

  // the timeline: green where many notes were 100s, yellow where they were 50s, and a tick for each hit, as long as
  // its error and in its judgement's colour
  useEffect(() => {
    const el = strip.current;
    const w = el?.clientWidth ?? 0;
    const h = el?.clientHeight ?? 0;
    const ctx = fit(el, w, h);
    if (!el || !ctx) return;
    ctx.clearRect(0, 0, w, h);
    for (const z of accuracyZones(pb.notes, pb.start, pb.end, Math.max(20, Math.round(w / 4)))) {
      const x = ((z.from - pb.start) / length) * w;
      const zw = ((z.to - z.from) / length) * w + 0.5;
      const green = zoneTint(z.share100, TINT_100.from, TINT_100.full);
      const yellow = zoneTint(z.share50, TINT_50.from, TINT_50.full);
      if (green > 0) {
        ctx.globalAlpha = 0.45 * green;
        ctx.fillStyle = C.good;
        ctx.fillRect(x, 0, zw, h);
      }
      if (yellow > 0) {
        ctx.globalAlpha = 0.55 * yellow;
        ctx.fillStyle = C.yellow;
        ctx.fillRect(x, 0, zw, h);
      }
    }
    ctx.globalAlpha = 0.9;
    const room = h - 6;
    for (const n of pb.notes) {
      if (n.result <= 0 || n.error === null) continue;
      const x = ((n.time - pb.start) / length) * w;
      const tall = 3 + Math.min(1, Math.abs(n.error) / pb.hit50) * (room - 3);
      ctx.fillStyle = RESULT_COLORS[n.result] ?? RESULT_COLORS[300];
      ctx.fillRect(x - 0.5, (h - tall) / 2, 1, tall);
    }
    ctx.globalAlpha = 1;
  }, [pb, length, width]);

  // playing: the map's time moves with the clock, at the play's speed (DT's 1.5 in) times the one chosen; every frame
  // is drawn here, the page follows a few times a second
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let shown = last;
    const step = (wall: number) => {
      const next = Math.min(pb.end, now.current + (wall - last) * pb.rate * speed);
      last = wall;
      now.current = next;
      paint(next);
      if (wall - shown >= UI_EVERY_MS || next >= pb.end) {
        shown = wall;
        setTime(next);
      }
      if (next >= pb.end) setPlaying(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, pb, paint]);

  const toggle = () => {
    if (!playing && now.current >= pb.end) seek(pb.start);
    if (playing) setTime(now.current);
    setPlaying(!playing);
  };
  const again = () => {
    seek(pb.start);
    setPlaying(true);
  };
  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void root.current?.requestFullscreen?.();
  };

  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    seek(pb.start + ((e.clientX - r.left) / r.width) * length);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowLeft: -STEP_MS, ArrowRight: STEP_MS, PageDown: -PAGE_MS, PageUp: PAGE_MS };
    if (e.key in moves) seek(now.current + moves[e.key]);
    else if (e.key === "Home") seek(pb.start);
    else if (e.key === "End") seek(pb.end);
    else if (e.key === " ") toggle();
    else return;
    e.preventDefault();
  };

  const stats = statsAt(judged, time, pb.rate);
  const here = pb.mistakes.filter((m) => Math.abs(m.time - time) < 1);
  const counts = MISTAKE_KINDS.map((k) => ({ ...k, n: pb.mistakes.filter((m) => m.kind === k.kind).length })).filter((k) => k.n > 0);
  const previous = previousMistake(pb.mistakes, time);
  const next = nextMistake(pb.mistakes, time);
  const early = stats.meanError === null ? null : stats.meanError < 0 ? "early" : "late";
  const ended = !playing && time >= pb.end;
  const rank = grade(stats, about?.client ?? "stable");

  return (
    <Row joined>
      <TabletAreaCard view={view} note={note} pen={pen}>
        {side}
      </TabletAreaCard>
      <Card className="replay-card" title={title ?? "Replay"} hint={hint} actions={actions}>
        <div className={full ? "replay replay--full" : "replay"} ref={root}>
          <div className="replay__band">
            {about && (
              <div className="replay__about">
                <strong className="replay__map" title={about.map}>
                  {about.map}
                </strong>
                <span className="replay__tags">
                  {about.stars != null && <Badge tone="info">★ {about.stars.toFixed(2)}</Badge>}
                  {about.mods && about.mods !== "NM" && <Badge tone="bad">{about.mods}</Badge>}
                  {about.client && <Badge tone="muted">osu!{about.client}</Badge>}
                </span>
              </div>
            )}
            <dl className="replay__stats" aria-label="The play so far">
              <div className="replay__counts">
                <div className="replay__stat replay__stat--300">
                  <dt>300</dt>
                  <dd>{stats.n300}</dd>
                </div>
                <div className="replay__stat replay__stat--100">
                  <dt>100</dt>
                  <dd>{stats.n100}</dd>
                </div>
                <div className="replay__stat replay__stat--50">
                  <dt>50</dt>
                  <dd>{stats.n50}</dd>
                </div>
                <div className="replay__stat replay__stat--miss">
                  <dt>Miss</dt>
                  <dd>{stats.miss}</dd>
                </div>
              </div>
              <div className="replay__stat replay__stat--big">
                <dt>Accuracy</dt>
                <dd>{pct(stats.accuracy)}</dd>
              </div>
              <div className="replay__stat replay__stat--big">
                <dt>UR</dt>
                <dd>{stats.ur === null ? "–" : stats.ur.toFixed(0)}</dd>
              </div>
              <div className="replay__stat replay__stat--big">
                <dt>Hit error</dt>
                <dd>{stats.meanError === null ? "–" : `${Math.abs(stats.meanError).toFixed(1)} ms ${early}`}</dd>
              </div>
            </dl>
          </div>
          <div className="replay__field" ref={box}>
            <canvas ref={canvas} className="replay__canvas" role="img" aria-label="The replay on its map, the keys pressed and the hit errors" />
            {ended && (
              <div className="replay__end" role="group" aria-label="The play's result">
                <div className="replay__result">
                  <span className={`replay__rank replay__rank--${rank.toLowerCase()}`}>{rank}</span>
                  <span className="replay__result-value">{pct(stats.accuracy)}</span>
                  {about?.combo != null && (
                    <span className="replay__result-value">
                      {about.combo}× <span className="replay__result-unit">best combo{about.mapCombo ? ` of ${about.mapCombo}` : ""}</span>
                    </span>
                  )}
                </div>
                <div className="replay__result-counts">
                  <span className="replay__stat--300">{stats.n300}</span>
                  <span className="replay__stat--100">{stats.n100}</span>
                  <span className="replay__stat--50">{stats.n50}</span>
                  <span className="replay__stat--miss">{stats.miss}</span>
                </div>
                <div className="replay__result-actions">
                  <Button variant="primary" size="sm" onClick={again}>
                    <IconRefresh /> Watch again
                  </Button>
                  {onAnother && (
                    <Button size="sm" onClick={onAnother}>
                      Pick another replay
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
          <p className="replay__moment" aria-live="polite">
            {here.length ? (
              here.map((m) => (
                <span key={`${m.kind}-${m.time}`} className={`replay__said replay__said--${m.kind}`}>
                  <code>{m.timestamp}</code> {m.label}
                </span>
              ))
            ) : (
              <span className="muted">{counts.length ? "Press a mark on the timeline to jump to that moment." : "No misses, combo breaks or missed slider ends: a clean play."}</span>
            )}
          </p>
          <div className="replay__timeline">
            <div className="replay__strip">
              <canvas ref={strip} className="replay__zones" aria-hidden="true" />
              <div className="replay__marks">{marks}</div>
            </div>
            <div
              ref={track}
              className="replay__track"
              role="slider"
              tabIndex={0}
              aria-label="Position in the replay"
              aria-valuemin={Math.round(pb.start)}
              aria-valuemax={Math.round(pb.end)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={playerClock(time)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                fromPointer(e);
              }}
              onPointerMove={(e) => e.currentTarget.hasPointerCapture?.(e.pointerId) && fromPointer(e)}
              onKeyDown={onKey}
            >
              <div ref={played} className="replay__played" />
              <div ref={thumb} className="replay__thumb" />
            </div>
          </div>
          <div className="replay__controls">
            <div className="replay__buttons">
              <Button icon variant="primary" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={toggle}>
                {playing ? <IconPause /> : <IconPlay />}
              </Button>
              <Button icon variant="ghost" aria-label="Previous mistake" title="Previous mistake" disabled={!previous} onClick={() => jump(previous)}>
                <IconChevronLeft />
              </Button>
              <Button icon variant="ghost" aria-label="Next mistake" title="Next mistake" disabled={!next} onClick={() => jump(next)}>
                <IconChevronRight />
              </Button>
              <span className="replay__clock">
                {playerClock(time)} / {playerClock(pb.end)}
              </span>
            </div>
            <Segmented block label="Speed" value={speed} onChange={setSpeed} options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
            <div className="replay__tools">
              {skinPicker}
              <Button icon variant="ghost" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"} onClick={fullScreen}>
                {full ? <IconShrink /> : <IconExpand />}
              </Button>
            </div>
          </div>
          <div className="replay__legends">
            <ul className="replay__legend" aria-label="Mistakes on the timeline">
              {counts.map((k) => (
                <li key={k.kind}>
                  <span className={`replay__dot replay__dot--${k.kind}`} aria-hidden="true" />
                  {k.label} <b>{k.n}</b>
                </li>
              ))}
            </ul>
            <ul className="replay__legend" aria-label="The timeline's tint">
              <li>
                <span className="replay__swatch" aria-hidden="true" />
                many 100s
              </li>
              <li>
                <span className="replay__swatch replay__swatch--50" aria-hidden="true" />
                many 50s
              </li>
            </ul>
          </div>
        </div>
      </Card>
    </Row>
  );
}
