/** The replay player of Detailed Map Analysis (#199): the play on its map, with every miss, slider break and missed
 * slider end on the timeline; one press jumps to that moment. */
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isBusy } from "../api/client";
import { usePlayback } from "../api/queries";
import { chartTheme } from "../charts/palette";
import {
  MISTAKE_KINDS,
  SPEEDS,
  cursorAt,
  keysHeld,
  nextMistake,
  playerClock,
  previousMistake,
  sliderPath,
  type Mistake,
  type Playback,
} from "../lib/replay";
import { useTheme } from "../lib/theme";
import { Alert, Button, EmptyState, IconChevronLeft, IconChevronRight, IconPause, IconPlay, Segmented, Spinner } from "../shared";
import { FRAME_H, FRAME_W, drawReplay, type Scene } from "./replayCanvas";

/** Loads the replay ``path`` and plays it. */
export function ReplayPlayer({ path, online }: { path: string; online: boolean }) {
  const q = usePlayback(path, online);
  if (q.data) return <Player pb={q.data} />;
  if (q.error && !isBusy(q.error)) return <Alert tone="bad">{q.error.message}</Alert>;
  return (
    <EmptyState icon={<Spinner />} title="Loading the replay…">
      The notes, your cursor and every miss are read from the replay.
    </EmptyState>
  );
}

const STEP_MS = 1000; // ← / → on the timeline: a second of the map
const PAGE_MS = 5000;

/** The player of one replay: a playfield, the timeline with its mistakes, and the controls. */
export function Player({ pb }: { pb: Playback }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const now = useRef(pb.start);
  const [time, setTime] = useState(pb.start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [width, setWidth] = useState(0);
  const { dark } = useTheme();
  const paths = useMemo(() => pb.notes.map((n) => (n.kind === "slider" ? sliderPath(n) : null)), [pb]);
  const length = Math.max(1, pb.end - pb.start);
  const at = (t: number) => ((Math.min(pb.end, Math.max(pb.start, t)) - pb.start) / length) * 100;

  const seek = useCallback(
    (t: number) => {
      const c = Math.min(pb.end, Math.max(pb.start, t));
      now.current = c;
      setTime(c);
    },
    [pb],
  );
  // a mistake pressed: the replay stops at its moment, so it can be looked at
  const jump = (m: Mistake | undefined) => {
    if (!m) return;
    setPlaying(false);
    seek(m.time);
  };

  // the canvas follows its box's width
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // draw the moment shown
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || width <= 0) return;
    const ratio = window.devicePixelRatio || 1;
    const height = (width * FRAME_H) / FRAME_W;
    if (c.width !== Math.round(width * ratio)) {
      c.width = Math.round(width * ratio);
      c.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const scene: Scene = { pb, paths, theme: chartTheme(dark), font: getComputedStyle(c).fontFamily || "sans-serif" };
    drawReplay(ctx, scene, time, width);
  }, [pb, paths, dark, time, width]);

  // playing: the map's time moves with the clock, at the play's speed (DT's 1.5 in) times the one chosen
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const step = (wall: number) => {
      const next = Math.min(pb.end, now.current + (wall - last) * pb.rate * speed);
      last = wall;
      now.current = next;
      setTime(next);
      if (next >= pb.end) setPlaying(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, pb]);

  const toggle = () => {
    if (!playing && now.current >= pb.end) seek(pb.start);
    setPlaying(!playing);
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
    else return;
    e.preventDefault();
  };

  const cursor = cursorAt(pb.frames, time);
  const keys = keysHeld(cursor?.keys ?? 0);
  const here = pb.mistakes.filter((m) => Math.abs(m.time - time) < 1);
  const counts = MISTAKE_KINDS.map((k) => ({ ...k, n: pb.mistakes.filter((m) => m.kind === k.kind).length })).filter((k) => k.n > 0);
  const previous = previousMistake(pb.mistakes, time);
  const next = nextMistake(pb.mistakes, time);

  return (
    <div className="replay">
      <div className="replay__field" ref={box}>
        <canvas ref={canvas} className="replay__canvas" role="img" aria-label="The replay on its map" />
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
        <div className="replay__marks">
          {pb.mistakes.map((m, i) => (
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
          ))}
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
          <div className="replay__played" style={{ width: `${at(time)}%` }} />
          <div className="replay__thumb" style={{ left: `${at(time)}%` }} />
        </div>
      </div>
      <div className="replay__controls">
        <Button icon variant="primary" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={toggle}>
          {playing ? <IconPause /> : <IconPlay />}
        </Button>
        <Button icon aria-label="Previous mistake" title="Previous mistake" disabled={!previous} onClick={() => jump(previous)}>
          <IconChevronLeft />
        </Button>
        <Button icon aria-label="Next mistake" title="Next mistake" disabled={!next} onClick={() => jump(next)}>
          <IconChevronRight />
        </Button>
        <span className="replay__clock">
          {playerClock(time)} / {playerClock(pb.end)}
        </span>
        <span className="replay__keys" aria-label="Keys held">
          {(["k1", "k2", "m1", "m2"] as const).map((k) => (
            <span key={k} className={keys[k] ? "replay__key on" : "replay__key"}>
              {k.toUpperCase()}
            </span>
          ))}
        </span>
      </div>
      <div className="replay__foot">
        <Segmented label="Speed" value={speed} onChange={setSpeed} options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
        <ul className="replay__legend" aria-label="Mistakes on the timeline">
          {counts.map((k) => (
            <li key={k.kind}>
              <span className={`replay__dot replay__dot--${k.kind}`} aria-hidden="true" />
              {k.label} <b>{k.n}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
