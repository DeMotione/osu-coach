/** The replay player of Detailed Map Analysis (#199): on the left the player's tablet, its area and the pen moving
 * in it (a mouse player's mouse map and its movement); on the right the play on its map (with the player's osu! skin when one is chosen), the keys pressed, the
 * judgements so far and the hit errors, and a timeline with every miss, slider break and missed slider end (one press
 * jumps there), each hit's error, and the stretches with many 100s or 50s tinted.
 *
 * Playing draws straight onto the canvases every frame; the page itself (the clock, the counts) is updated a few times
 * a second, so the replay stays smooth on a slow computer. */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isBusy, type Schemas } from "../api/client";
import { useChooseSkin, useChosenSkin, useMapMusic, usePlayback, useSetup, useSkins, useUploadSkin } from "../api/queries";
import { C, RESULT_COLORS, chartTheme } from "../charts/palette";
import { MISTAKE_KINDS, SPEEDS, nextMistake, playerClock, previousMistake, type Mistake, type Playback } from "../lib/replay";
import { TINT_100, TINT_50, accuracyZones, grade, judgements, statsAt, zoneTint } from "../lib/replayStats";
import { loadSkin, type LoadedSkin } from "../lib/skin";
import { DRIFT_MS, ReplaySound, hitSoundTimes, type MusicState } from "../lib/replaySound";
import { handView, setupNote, type TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  FileButton,
  IconChevronLeft,
  IconChevronRight,
  IconExpand,
  IconMute,
  IconPalette,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconShrink,
  IconVolume,
  Row,
  Segmented,
  Select,
  Slider,
  Spinner,
} from "../shared";
import { FRAME_H, FRAME_W, drawReplay, makeScene } from "./replayCanvas";
import { drawPen, penPlace } from "./replayTablet";
import { TabletAreaCard } from "./TabletArea";

/** The play's map and result, for the band over the replay and its end. */
export interface About {
  map: string;
  stars?: number | null;
  mods?: string;
  client?: "stable" | "lazer" | null;
  combo?: number | null;
  mapCombo?: number | null;
  /** the map's main BPM and settings with the play's mods and speed (``rate``: 1.5 = DT), for the field over
   * the replay */
  bpm?: number | null;
  rate?: number | null;
  ar?: number | null;
  od?: number | null;
  cs?: number | null;
  hp?: number | null;
}

/** The line between the tablet and the replay: dragged, it makes one of them larger and the other smaller (#212). */
const SPLIT = { label: "Size of the replay and what is beside it", remember: "osu-coach.replay-split" };

/** What the two cards say around the replay: the right card's ``title``, ``hint`` and ``actions``, the play
 * (``about``) and how to pick another (``onAnother``). */
export interface Around {
  title?: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  about?: About;
  onAnother?: () => void;
}

/** The tablet and the replay ``path`` (null: none to watch, ``empty`` says why), loaded and played with the player's
 * setup (the pen on the tablet) and skin. */
export function ReplayView({ path, online = true, empty, ...around }: Around & { path: string | null; online?: boolean; empty?: ReactNode }) {
  const q = usePlayback(path, online);
  const setup = useSetup();
  const view = useMemo(() => (setup.data ? handView(setup.data) : null), [setup.data]);
  const note = view ? setupNote(view, setup.data) : "";
  const skin = useLoadedSkin();
  const data = path ? q.data : undefined;
  // the map's background: its own image from its folder (osu!stable), else the set's cover from osu!'s servers when
  // going online is allowed (the browser keeps it in its cache: nothing is saved here)
  const background = !data
    ? null
    : data.background
      ? `/api/check/background?path=${encodeURIComponent(path as string)}`
      : online && data.set_id
        ? `https://assets.ppy.sh/beatmaps/${data.set_id}/covers/cover.jpg`
        : null;
  // its music: from its folder (osu!stable), else downloaded once (osu!lazer keeps it where it can't be read)
  // tried whenever the map's beatmap set is known (the server says no when downloads are off)
  const music = useMapMusic(path, online && !!data && !data.audio && (!!data.audio_download || data.set_id > 0));
  const audio = data?.audio || music.data ? `/api/check/audio?path=${encodeURIComponent(path as string)}` : null;
  const audioNote = audio
    ? null
    : music.isFetching
      ? "Downloading the map's music…"
      : music.isError || music.data === false
        ? "The map's music couldn't be downloaded: only the hits are heard."
        : "The map's music isn't on this computer: only the hits are heard.";
  if (data)
    return (
      <Player
        pb={data}
        view={view}
        note={note}
        skin={skin}
        skinPicker={<SkinPicker />}
        background={background}
        audio={audio}
        audioNote={audioNote}
        audioComing={!audio && music.isFetching}
        {...around}
      />
    );
  return (
    <Row joined resize={SPLIT}>
      <TabletAreaCard view={view} note={note} />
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
  "The skins of osu!stable are listed by themselves. osu!lazer keeps its skins in its own database: export one there (Settings → Skin → Export) and it is listed here, or add any .osk file.";

/** Which skin the replays are drawn with, behind an icon: osu! coach's own look, a skin of osu!stable or one exported
 * in osu!lazer (imported when picked), or a skin file added here. */
function SkinPicker() {
  const [open, setOpen] = useState(false);
  const list = useSkins();
  const choose = useChooseSkin();
  const upload = useUploadSkin();
  const busy = choose.isPending || upload.isPending;
  const error = choose.error ?? upload.error;
  const skins = list.data?.skins ?? [];
  const current = skins.find((s) => s.ref === list.data?.chosen)?.name ?? "osu! coach";
  return (
    <>
      <Button icon size="sm" variant="ghost" aria-label={`Skin: ${current}`} title={`Skin: ${current}`} onClick={() => setOpen(true)}>
        <IconPalette />
      </Button>
      {open && (
        <Dialog
          title="Skin"
          className="replay-skin"
          onClose={() => setOpen(false)}
          foot={
            <Button variant="primary" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        >
          <Field label="Draw the replays with">
            <Select value={list.data?.chosen ?? OWN_LOOK} disabled={busy || !list.data} onChange={(e) => choose.mutate(e.target.value || null)}>
              <option value={OWN_LOOK}>osu! coach</option>
              {skins.map((s) => (
                <option key={s.ref} value={s.ref}>
                  {s.name} ({SOURCE[s.source]}
                  {s.in_use ? ", in use" : ""})
                </option>
              ))}
            </Select>
          </Field>
          <div className="replay-skin__add">
            <FileButton size="sm" accept=".osk" disabled={busy} onFile={(f) => upload.mutate(f)}>
              <IconPlus /> Add a skin file (.osk)
            </FileButton>
            {busy && <Spinner />}
          </div>
          {error && <Alert tone="bad">{error.message}</Alert>}
          <p className="small muted">{SKIN_HELP}</p>
        </Dialog>
      )}
    </>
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

const MUTED_KEY = "osu-coach.replay-muted";

/** Whether the player muted the replays (kept in the browser). */
function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(MUTED_KEY, "1");
    else localStorage.removeItem(MUTED_KEY);
  } catch {
    // no storage: muted for this page only
  }
}

const VOLUME_KEY = "osu-coach.replay-volume";

/** How loud the player wants the replays, 0–1 (kept in the browser). */
function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY) ?? "");
    return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.7;
  } catch {
    return 0.7;
  }
}

function writeVolume(volume: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // no storage: this volume for this page only
  }
}

const one = (v: number | null | undefined, digits: number) => (v == null ? null : v.toFixed(digits));

/** The strip of the map's settings: label, value, what it means (only those known). */
function aboutTheMap(about: About | undefined): [string, string, string | undefined][] {
  if (!about) return [];
  const rows: [string, string | null, string | undefined][] = [
    ["BPM", one(about.bpm, 0), "Main BPM of the map at the speed of this play."],
    ["Speed", about.rate == null ? null : `×${+about.rate.toFixed(3)}`, "1.5 = DT/NC, 0.75 = HT; lazer can set any rate."],
    ["AR", one(about.ar, 1), "With the mods of this play (HR, EZ, DT, Difficulty Adjust, …)."],
    ["OD", one(about.od, 1), undefined],
    ["CS", one(about.cs, 1), undefined],
    ["HP", one(about.hp, 1), undefined],
  ];
  return rows.filter((r): r is [string, string, string | undefined] => r[1] !== null);
}

const DOWNLOAD_WAIT_MS = 10_000; // how long a replay just started waits for its music to be downloaded, at most
const STEER_MS = 200; // the replay closes most of a gap to the music in this time (real ms; smooth, on any screen)

const CLEAN = "No misses, combo breaks or missed slider ends: a clean play.";

const pct = (v: number | null) => (v === null ? "–" : `${(v * 100).toFixed(2)}%`);

/** Whether what has the focus does something with Space itself: a field typed in, or a control reached with Tab
 * (``tabbed``). A button clicked with the mouse keeps the focus too, but Space is then meant for the replay (#207);
 * :focus-visible doesn't tell them apart, as browsers turn it on at the first key pressed. */
function usesSpace(target: EventTarget | null, tabbed: boolean): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.matches("textarea, select, input:not([type=radio], [type=range], [type=checkbox])")) return true;
  return tabbed && target.matches("a, button, input, summary, [tabindex]");
}

/** The player of one replay. ``view``: the player's tablet and area, or screen (null: not set up); ``note``: what the
 * tablet's drawing assumes; ``skin``: the skin to draw with (null: osu! coach's own look); ``skinPicker``: where the
 * skin is chosen. */
export function Player({
  pb,
  view = null,
  note,
  skin = null,
  skinPicker,
  background = null,
  audio = null,
  audioNote = null,
  audioComing = false,
  title,
  hint,
  actions,
  about,
  onAnother,
}: Around & {
  pb: Playback;
  view?: TabletView | null;
  note?: string;
  skin?: LoadedSkin | null;
  skinPicker?: ReactNode;
  /** the map's background image (blurred and dimmed behind the replay), or null */
  background?: string | null;
  /** the map's music, or null (then only the hit sounds are heard) */
  audio?: string | null;
  /** why there is no music (it is downloading, can't be had), or null */
  audioNote?: string | null;
  /** the music is being downloaded: a replay started meanwhile waits for it (not for good) */
  audioComing?: boolean;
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
  const fieldH = useRef(0);
  const trackW = useRef(0);
  const [time, setTime] = useState(pb.start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [size, setSize] = useState({ w: 0, h: 0 }); // the playfield's, css px
  const [penSize, setPenSize] = useState("");
  const [full, setFull] = useState(false);
  const [muted, setMuted] = useState(() => readMuted());
  const [volume, setVolume] = useState(() => readVolume());
  const [musicState, setMusicState] = useState<MusicState>("none");
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);
  const font = useMemo(() => (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) || "sans-serif", []);
  // the replay is always dark, as in the game (and on the map's dimmed background)
  const fieldTheme = useMemo(() => chartTheme(true), []);
  const scene = useMemo(() => makeScene(pb, fieldTheme, font, skin), [pb, fieldTheme, font, skin]);
  const [failed, setFailed] = useState<string | null>(null);
  const judged = useMemo(() => judgements(pb.notes), [pb]);
  const length = Math.max(1, pb.end - pb.start);
  const at = useCallback((t: number) => ((Math.min(pb.end, Math.max(pb.start, t)) - pb.start) / length) * 100, [pb, length]);

  /** Draw the moment ``t``: the playfield, the pen, and the timeline's position. */
  const paint = useCallback(
    (t: number) => {
      const w = fieldW.current;
      const h = fieldH.current;
      const ctx = fit(canvas.current, w, h);
      // full screen: the whole screen, the keys at its right edge as in the game
      if (ctx) drawReplay(ctx, scene, t, w, full ? h : undefined);
      const c = pen.current;
      if (view && c) {
        const pw = c.clientWidth;
        const ph = c.clientHeight;
        const pctx = fit(c, pw, ph);
        if (pctx) drawPen(pctx, view, penPlace(view, pw, ph), pb.frames, pb.rate, t, pw, ph, theme);
      }
      // moved, not resized: a new width or left would lay the whole page out again on every frame
      const p = at(t);
      if (played.current) played.current.style.transform = `translateX(${p - 100}%)`;
      if (thumb.current) thumb.current.style.transform = `translate(calc(${(p / 100) * trackW.current}px - 50%), -50%)`;
    },
    [scene, view, pb, theme, at, full],
  );
  // the playing replay draws with the latest of it: another skin, theme or size must not stop it (and its music)
  const draw = useRef(paint);
  useEffect(() => {
    draw.current = paint;
  }, [paint]);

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
      // full screen: all the room the screen leaves; else 16:9
      const w = el.clientWidth;
      const h = full ? el.clientHeight : (w * FRAME_H) / FRAME_W;
      fieldW.current = w;
      fieldH.current = h;
      trackW.current = track.current?.clientWidth ?? 0;
      setSize((o) => (o.w === w && o.h === h ? o : { w, h }));
      setPenSize(pen.current ? `${pen.current.clientWidth}x${pen.current.clientHeight}` : "");
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (pen.current) ro.observe(pen.current);
    return () => ro.disconnect();
  }, [view, full]);

  useEffect(() => {
    const changed = () => setFull(!!root.current && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  // a still moment (a seek, a resize, another skin or theme): draw it once
  useEffect(() => {
    if (!playing) paint(now.current);
  }, [paint, playing, time, size, penSize]);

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
  }, [pb, length, size.w]);

  // the sound: the map's music and a hit sound for each hit (the skin's, or a click)
  const sound = useRef<ReplaySound | null>(null);
  const hitUrl = skin?.hitsound ?? null;
  useEffect(() => {
    const s = new ReplaySound(audio, null, hitSoundTimes(pb.notes), setMusicState);
    sound.current = s;
    return () => {
      s.dispose();
      if (sound.current === s) sound.current = null;
    };
  }, [audio, pb]);
  useEffect(() => {
    sound.current?.setHitSound(hitUrl);
  }, [hitUrl, audio, pb]);
  useEffect(() => {
    sound.current?.setMuted(muted);
    writeMuted(muted);
  }, [muted, audio, pb]);
  useEffect(() => {
    sound.current?.setVolume(volume);
    writeVolume(volume);
  }, [volume, audio, pb]);

  // started while its music is still being downloaded: the replay waits for it, rather than starting in silence
  const pressed = useRef(0); // when play was pressed (the clock's ms)
  const [held, setHeld] = useState(false);
  const holds = useRef(false);
  useEffect(() => {
    holds.current = audioComing && !muted;
  }, [audioComing, muted]);

  // playing: the map's time moves with the clock, at the play's speed (DT's 1.5 in) times the one chosen; every frame
  // is drawn here, the page follows a few times a second
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let shown = last;
    const rate = pb.rate * speed;
    const heard = sound.current;
    heard?.start(now.current, rate);
    const step = (wall: number) => {
      const wait = holds.current && wall - pressed.current < DOWNLOAD_WAIT_MS;
      setHeld(wait);
      if (wait) {
        last = wall;
        frame = requestAnimationFrame(step);
        return;
      }
      const from = now.current;
      const passed = Math.max(0, wall - last);
      // while the music loads or moves the replay waits for it, so the two go on together
      let next = heard?.waiting(wall) ? from : from + passed * rate;
      // the replay keeps to the music, gently, rather than the music being moved to the replay (moving it stutters)
      const heardAt = heard?.musicAt() ?? null;
      if (heardAt !== null && Math.abs(heardAt - next) <= DRIFT_MS * rate) next += (heardAt - next) * (1 - Math.exp(-passed / STEER_MS));
      next = Math.min(pb.end, Math.max(from, next)); // never backwards
      last = wall;
      now.current = next;
      heard?.frame(next, rate, wall);
      draw.current(next);
      if (wall - shown >= UI_EVERY_MS || next >= pb.end) {
        shown = wall;
        setTime(next);
      }
      if (next >= pb.end) setPlaying(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setHeld(false);
      heard?.stop();
    };
  }, [playing, speed, pb, audio]);

  // the sound starts in the press itself: browsers allow sound that a press starts
  const toggle = () => {
    pressed.current = performance.now();
    if (!playing && now.current >= pb.end) seek(pb.start);
    if (playing) setTime(now.current);
    else sound.current?.start(now.current, pb.rate * speed);
    setPlaying(!playing);
  };
  const again = () => {
    pressed.current = performance.now();
    seek(pb.start);
    sound.current?.start(pb.start, pb.rate * speed);
    setPlaying(true);
  };
  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void root.current?.requestFullscreen?.();
  };

  // Space opens the replay in full screen, and leaves it (#207)
  const tabbed = useRef(false); // the focus was moved with Tab since the last click
  useEffect(() => {
    const onClick = () => void (tabbed.current = false);
    const onTab = (e: globalThis.KeyboardEvent) => void (e.key === "Tab" && (tabbed.current = true));
    const onSpace = (e: globalThis.KeyboardEvent) => {
      if (e.key !== " " || e.repeat || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const field = box.current?.getBoundingClientRect();
      const inView = !!field && field.bottom >= 0 && field.top <= window.innerHeight; // else Space scrolls the page
      if (!inView || usesSpace(e.target, tabbed.current) || document.querySelector("dialog[open]")) return;
      e.preventDefault(); // neither scrolls the page nor presses the button clicked last
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void root.current?.requestFullscreen?.();
    };
    window.addEventListener("pointerdown", onClick, true);
    window.addEventListener("keydown", onTab, true);
    window.addEventListener("keydown", onSpace);
    return () => {
      window.removeEventListener("pointerdown", onClick, true);
      window.removeEventListener("keydown", onTab, true);
      window.removeEventListener("keydown", onSpace);
    };
  }, []);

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
    else if (e.key === " " && usesSpace(e.currentTarget, tabbed.current)) toggle();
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
  const mapStats = aboutTheMap(about);
  // what the music is doing, over the replay: while it downloads or the browser holds it back, always; why there is
  // none, while the replay stands still
  const musicNote = muted
    ? null
    : musicState === "blocked"
      ? "The browser held the music back: press play again."
      : musicState === "failed"
        ? playing
          ? null
          : "The map's music couldn't be played."
        : held
          ? "Downloading the map's music: the replay starts with it."
          : audioNote && (playing ? audioNote.startsWith("Downloading") : true)
            ? audioNote
            : null;

  return (
    <Row joined resize={SPLIT}>
      <TabletAreaCard view={view} note={note} pen={pen} />
      <Card
        className="replay-card"
        title={title ?? "Replay"}
        hint={hint}
        actions={actions}
        sub={
          <>
            {/* the play so far: the judgements, then accuracy, UR and the hit error */}
            <dl className="replay__stats" aria-label="The play so far">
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
              <div className="replay__stat replay__stat--figure">
                <dt>Accuracy</dt>
                <dd>{pct(stats.accuracy)}</dd>
              </div>
              <div className="replay__stat replay__stat--figure">
                <dt>UR</dt>
                <dd>{stats.ur === null ? "–" : stats.ur.toFixed(0)}</dd>
              </div>
              <div className="replay__stat replay__stat--figure">
                <dt>Hit error</dt>
                <dd>
                  {stats.meanError === null ? (
                    "–"
                  ) : (
                    <>
                      {Math.abs(stats.meanError).toFixed(1)} <small>ms {early}</small>
                    </>
                  )}
                </dd>
              </div>
            </dl>
            {about && (
              // the map, right over its replay: its name, stars, mods and client, and its settings with the play's mods and speed (#212)
              <div className="replay__band">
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
                {mapStats.length > 0 && (
                  <dl className="replay__stats replay__stats--map" aria-label="The map">
                    {mapStats.map(([label, value, help]) => (
                      <div key={label} className="replay__stat" title={help}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </>
        }
      >
        <div className={full ? "replay replay--full" : "replay"} ref={root}>
          <div className="replay__field" ref={box}>
            {background && failed !== background && (
              <img className="replay__bg" src={background} alt="" aria-hidden="true" onError={() => setFailed(background)} />
            )}
            {musicNote && (
              <span className="replay__sound-note" role="status">
                {musicNote}
              </span>
            )}
            <div className="replay__said-over" aria-live="polite">
              {here.map((m) => (
                <span key={`${m.kind}-${m.time}`} className={`replay__said replay__said--${m.kind}`}>
                  <code>{m.timestamp}</code> {m.label}
                </span>
              ))}
            </div>
            <canvas
              ref={canvas}
              className="replay__canvas"
              style={full && size.w ? { width: `${size.w}px`, height: `${size.h}px` } : undefined}
              role="img"
              aria-label="The replay on its map, the keys pressed and the hit errors"
            />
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
          {full ? (
            // full screen: how to use the timeline, and what its marks and tint mean
            <div className="replay__moment">
              <span className="muted">{counts.length ? "Press a mark on the timeline to jump to that moment." : CLEAN}</span>
              <div className="replay__legends" title="Each tick on the timeline is one hit: as tall as it was early or late, in its judgement's colour.">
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
          ) : counts.length ? null : (
            <p className="replay__clean muted">{CLEAN}</p>
          )}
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
              <div className="replay__rail">
                <div ref={played} className="replay__played" />
              </div>
              <div ref={thumb} className="replay__thumb" />
            </div>
          </div>
          <div className="replay__controls">
            <Button icon size="sm" variant="primary" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={toggle}>
              {playing ? <IconPause /> : <IconPlay />}
            </Button>
            <Button icon size="sm" variant="ghost" aria-label="Previous mistake" title="Previous mistake" disabled={!previous} onClick={() => jump(previous)}>
              <IconChevronLeft />
            </Button>
            <Button icon size="sm" variant="ghost" aria-label="Next mistake" title="Next mistake" disabled={!next} onClick={() => jump(next)}>
              <IconChevronRight />
            </Button>
            <span className="replay__clock">
              {playerClock(time)} / {playerClock(pb.end)}
            </span>
            <Segmented size="sm" label="Speed" value={speed} onChange={setSpeed} options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
            <div className="replay__tools">
              <span className="replay__sound">
                <Button
                  icon
                  size="sm"
                  variant="ghost"
                  aria-label={muted ? "Sound off" : "Sound on"}
                  aria-pressed={!muted}
                  title={[muted ? "Sound off: press to hear the map's music and the hits" : "Sound on", audioNote].filter(Boolean).join(". ")}
                  onClick={() => setMuted(!muted)}
                >
                  {muted || volume === 0 ? <IconMute /> : <IconVolume />}
                </Button>
                <span className="replay__volume">
                  <Slider
                    label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => {
                      setVolume(v);
                      if (muted && v > 0) setMuted(false);
                    }}
                  />
                </span>
              </span>
              {skinPicker}
              <Button icon size="sm" variant="ghost" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen (Space)" : "Full screen (Space)"} aria-keyshortcuts="Space" onClick={fullScreen}>
                {full ? <IconShrink /> : <IconExpand />}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </Row>
  );
}
