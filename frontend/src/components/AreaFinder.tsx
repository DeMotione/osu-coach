/** Gear's "Find area": the player scribbles over their whole tablet in full screen, and the area that fits how far their
 * hand comfortably reaches is worked out from it (lib/areaFinder.ts). Gear changes only when they take it; their tablet's
 * driver they set themselves. */
import { type PointerEvent, type RefObject, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { Background } from "../app/Background";
import { alpha, C, chartTheme, type ChartTheme } from "../charts/palette";
import {
  addSegment, type Area, areaSize, buildGrid, type DriverArea, driverArea, edges, findArea, type FinderOptions, type Found, type Line, LIMITS,
  loadOptions, newGrid, outlines, type Point, type ReachGrid, saveOptions, wholeTablet,
} from "../lib/areaFinder";
import { cx } from "../lib/cx";
import { mm, ratio } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import { Alert, ApplyStatus, Button, ChartPanel, Checkbox, Dialog, Field, Legend, type LegendItem, Numbers, Select, Slider, Stat, Switch } from "../shared";
import { type Setup, type SetupPatch, TabletField } from "./SetupForm";

/** What was drawn, on a tablet of ``w`` × ``h`` mm as it lies in front of the player. */
interface Drawing {
  w: number;
  h: number;
  lines: Line[];
  grid: ReachGrid;
}

const NO_FULL_SCREEN = "Full screen didn't open, and the area can't be measured without it. Try again, or open osu! coach in Chrome, Edge or Firefox.";

/** The button, and the window it opens. The drawing is kept until the page is left. */
export function FindArea({ setup, onChange }: { setup: Setup; onChange: (patch: SetupPatch) => void }) {
  const [open, setOpen] = useState(false);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  return (
    <>
      <Button size="sm" className="area-finder__open" onClick={() => setOpen(true)}>
        Find area
      </Button>
      {open && <FinderDialog setup={setup} onChange={onChange} drawing={drawing} onDrawing={setDrawing} onClose={() => setOpen(false)} />}
    </>
  );
}

function FinderDialog({ setup, onChange, drawing, onDrawing, onClose }: {
  setup: Setup;
  onChange: (patch: SetupPatch) => void;
  drawing: Drawing | null;
  onDrawing: (d: Drawing | null) => void;
  onClose: () => void;
}) {
  const whole = wholeTablet(setup);
  // a drawing made on a tablet of another size is none of this one
  const drawn = drawing && whole && drawing.w === whole.w && drawing.h === whole.h ? drawing : null;
  const [step, setStep] = useState<"start" | "draw" | "result">(drawn ? "result" : "start");
  const [hover, setHover] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [options, setOptions] = useState(loadOptions);
  const pad = useRef<HTMLDivElement>(null);

  const draw = async () => {
    setProblem(null);
    try {
      if (!pad.current?.requestFullscreen) throw new Error("no full screen");
      await pad.current.requestFullscreen();
      setStep("draw");
    } catch {
      setProblem(NO_FULL_SCREEN);
    }
  };
  const done = (lines: Line[], grid: ReachGrid) => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    if (whole) onDrawing(lines.length ? { w: whole.w, h: whole.h, lines, grid } : null);
    setStep(lines.length ? "result" : "start");
  };
  const change = (patch: Partial<FinderOptions>) => {
    const next = { ...options, ...patch };
    if (next.target === "play" && next.shape === "any") next.shape = "gear"; // circles need a screen of a shape
    setOptions(next);
    saveOptions(next);
  };
  const screen = setup.screen_w_px / setup.screen_h_px;
  const shown = useDeferredValue(options);
  const showing = step === "result" ? drawn : null;
  const found = useMemo(() => showing && findArea(showing.grid, shown, screen), [showing, shown, screen]);
  const area = found?.area ? driverArea(found.area, setup) : null;
  const take = (a: DriverArea) => {
    onChange({ area_w_mm: a.w, area_h_mm: a.h, area_x_mm: a.x, area_y_mm: a.y, area_rotation: a.rotation });
    onClose();
  };

  return (
    <Dialog
      title={showing ? "Your area" : "Find your area"}
      className={showing ? "area-finder area-finder--result" : "area-finder"}
      onClose={onClose}
      foot={
        showing ? (
          <>
            <Button
              onClick={() => {
                onDrawing(null);
                setStep("start");
              }}
            >
              Start over
            </Button>
            <Button onClick={() => void draw()}>Draw more</Button>
            <Button variant="primary" disabled={!area || shown !== options} onClick={() => area && take(area)}>
              Use in Gear
            </Button>
          </>
        ) : (
          <Button variant="primary" disabled={!whole} onClick={() => void draw()}>
            Start drawing
          </Button>
        )
      }
    >
      {showing && found ? (
        <Result drawing={showing} found={found} area={area} options={options} onOptions={change} busy={shown !== options} setup={setup} />
      ) : (
        <Start setup={setup} onChange={onChange} whole={whole} hover={hover} onHover={setHover} />
      )}
      {problem && <Alert tone="bad">{problem}</Alert>}
      <div className="area-pad" ref={pad} tabIndex={-1} hidden={step !== "draw"}>
        {step === "draw" && <Background still />}
        {step === "draw" && whole && <Pad box={pad} w={whole.w} h={whole.h} before={drawn} passes={options.passes} hover={hover} onDone={done} />}
      </div>
    </Dialog>
  );
}

/** What to do before drawing: the whole tablet must move the cursor over the whole screen, or the mm are wrong. */
function Start({ setup, onChange, whole, hover, onHover }: {
  setup: Setup;
  onChange: (patch: SetupPatch) => void;
  whole: DriverArea | null;
  hover: boolean;
  onHover: (on: boolean) => void;
}) {
  return (
    <>
      <div className="setup-form">
        <TabletField value={setup} onChange={onChange} />
      </div>
      <ol className="area-finder__steps">
        <li>
          <b>In your tablet driver, set the full tablet area on this whole screen</b>
          {whole && `: width ${mm(whole.w)}, height ${mm(whole.h)}, X ${mm(whole.x)}, Y ${mm(whole.y)}, rotation ${whole.rotation}`}. Turn off "force proportions" and any
          smoothing. With another area the result is wrong.
        </li>
        <li>Sit as you do when you play, with your tablet where it always is.</li>
        <li>Press Start drawing and scribble everywhere you can comfortably reach. Go over the edges at least 3 times. Don't stretch or move your arm.</li>
      </ol>
      {setup.client === "lazer" && setup.tablet_driver !== "otd" && (
        <p className="muted">The area in osu!lazer's own settings only works inside the game. Here your pen needs OpenTabletDriver or your tablet's own driver.</p>
      )}
      <Checkbox checked={hover} onChange={onHover}>
        Draw while hovering too, without pressing the pen down
      </Checkbox>
    </>
  );
}

const JUMP = 40; // mm: a pen that is back so far away was lifted, not drawn there

/** What the pen passed, as shapes in px of a picture ``W`` px wide. */
interface Reach {
  reached: Path2D;
  comfortable: Path2D;
}

function shape(lines: Line[], k: number): Path2D {
  const path = new Path2D();
  for (const line of lines) {
    for (const [i, p] of line.entries()) if (i) path.lineTo(p[0] * k, p[1] * k);
      else path.moveTo(p[0] * k, p[1] * k);
    path.closePath();
  }
  return path;
}

function reachOf({ w, h, hits }: ReachGrid, passes: number, k: number): Reach {
  return { reached: shape(outlines(w, h, (c) => hits[c] > 0), k), comfortable: shape(outlines(w, h, (c) => hits[c] >= passes), k) };
}

/** Grey where the pen came too few times, blue where it came often enough; ``line``: how thick their edges are, px. */
function paintReach(ctx: CanvasRenderingContext2D, { reached, comfortable }: Reach, theme: ChartTheme, line: number) {
  ctx.lineJoin = "round";
  ctx.lineWidth = line;
  ctx.fillStyle = alpha(theme.text, 0.13);
  ctx.strokeStyle = alpha(theme.text, 0.4);
  ctx.fill(reached, "evenodd");
  ctx.stroke(reached);
  ctx.fillStyle = alpha(C.info, 0.3);
  ctx.strokeStyle = C.info;
  ctx.fill(comfortable, "evenodd");
  ctx.stroke(comfortable);
}

const TRAIL_MS = 320; // how long the line behind the pen takes to fade
const TRAIL_PX = 9;

/** The whole screen, drawn on with the pen: ``box`` is the element in full screen. */
function Pad({ box, w, h, before, passes, hover, onDone }: {
  box: RefObject<HTMLDivElement | null>;
  w: number;
  h: number;
  before: Drawing | null;
  passes: number;
  hover: boolean;
  onDone: (lines: Line[], grid: ReachGrid) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { dark } = useTheme();
  const [empty, setEmpty] = useState(!before);
  const [begin] = useState(() => {
    const lines = before ? [...before.lines] : [];
    return { lines, grid: lines.length ? buildGrid(w, h, lines) : newGrid(w, h) };
  });
  const ink = useRef<{ lines: Line[]; grid: ReachGrid; line: Line | null; dirty: boolean }>({ ...begin, line: null, dirty: true });
  const trail = useRef<{ p: Point; at: number; joined: boolean }[]>([]);
  const finish = useRef(onDone);
  useEffect(() => {
    finish.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const el = box.current;
    el?.focus();
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      finish.current(ink.current.lines, ink.current.grid);
    };
    const onKey = (e: KeyboardEvent) => {
      const now = ink.current;
      if (e.code === "Space" || e.code === "Enter" || e.code === "Escape") {
        e.preventDefault(); // Esc leaves the drawing, not the window under it
        end();
      } else if ((e.code === "KeyZ" || e.code === "KeyC") && !e.repeat) {
        now.lines = e.code === "KeyZ" ? now.lines.slice(0, -1) : [];
        now.line = null;
        now.grid = buildGrid(w, h, now.lines);
        now.dirty = true;
        trail.current = [];
        setEmpty(!now.lines.length);
      }
    };
    const left = () => document.fullscreenElement !== el && end();
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", left);
    const theme = chartTheme(dark);
    let reach: Reach | null = null;
    let fading = false;
    let frame = requestAnimationFrame(function paint() {
      frame = requestAnimationFrame(paint);
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      const now = ink.current;
      if (!c || !ctx) return;
      const sharp = window.devicePixelRatio || 1;
      const [W, H] = [Math.round(window.innerWidth * sharp), Math.round(window.innerHeight * sharp)];
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
        reach = null;
      }
      if (now.dirty) reach = null;
      if (reach && !fading) return;
      now.dirty = false;
      // the shapes are worked out in mm, then stretched over the screen: its shape isn't the tablet's
      reach ??= reachOf(now.grid, passes, 1);
      const time = performance.now();
      trail.current = trail.current.filter((t) => time - t.at < TRAIL_MS);
      fading = trail.current.length > 0;
      ctx.clearRect(0, 0, W, H);
      const onScreen = new DOMMatrix([W / w, 0, 0, H / h, 0, 0]);
      const stretched = (path: Path2D) => {
        const out = new Path2D();
        out.addPath(path, onScreen);
        return out;
      };
      paintReach(ctx, { reached: stretched(reach.reached), comfortable: stretched(reach.comfortable) }, theme, 3 * sharp);
      ctx.strokeStyle = C.accent;
      ctx.lineCap = "round";
      trail.current.forEach((t, i) => {
        const last = trail.current[i - 1];
        if (!last || !t.joined) return;
        ctx.lineWidth = Math.max(1, TRAIL_PX * sharp * (1 - (time - t.at) / TRAIL_MS));
        ctx.beginPath();
        ctx.moveTo((last.p[0] / w) * W, (last.p[1] / h) * H);
        ctx.lineTo((t.p[0] / w) * W, (t.p[1] / h) * H);
        ctx.stroke();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", left);
    };
  }, [box, w, h, passes, dark]);

  const share = (v: number, all: number) => Math.min(1, Math.max(0, v / (all - 1)));
  const add = (e: { clientX: number; clientY: number }) => {
    const now = ink.current;
    const p: Point = [share(e.clientX, window.innerWidth) * w, share(e.clientY, window.innerHeight) * h];
    let last = now.line?.at(-1);
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) > JUMP) {
      last = undefined;
      now.line = null;
    }
    if (!now.line) {
      now.line = [];
      now.lines.push(now.line);
    }
    now.line.push(p);
    addSegment(now.grid, last, p);
    now.dirty = true;
    trail.current.push({ p, at: performance.now(), joined: !!last });
    setEmpty(false);
  };
  const lift = () => void (ink.current.line = null);
  const draws = (e: PointerEvent) => hover || (e.buttons & 1) === 1;
  return (
    <>
      <canvas
        ref={canvas}
        className="area-pad__canvas"
        role="img"
        aria-label="Draw here with your pen"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!draws(e)) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          if (!hover) lift();
          add(e);
        }}
        onPointerMove={(e) => {
          if (!draws(e)) return lift();
          const between = e.nativeEvent.getCoalescedEvents?.() ?? []; // a pen is faster than the screen
          (between.length ? between : [e]).forEach(add);
        }}
        onPointerUp={() => !hover && lift()}
        onPointerCancel={lift}
        onPointerLeave={lift}
      />
      <div className={cx("area-pad__title", !empty && "area-pad__title--gone")} aria-hidden={!empty}>
        <p className="area-pad__heading">Scribble everywhere you can comfortably reach</p>
        <p>Keep going over it until it is blue, the edges too.</p>
      </div>
      <div className="area-pad__bar">
        <Legend items={PAD_LEGEND} />
        <p className="area-pad__keys">
          <span><kbd>Space</kbd> Finish</span>
          <span><kbd>Z</kbd> Undo</span>
          <span><kbd>C</kbd> Clear</span>
        </p>
      </div>
    </>
  );
}

const PAD_LEGEND: LegendItem[] = [
  { label: "Comfortable", color: "below" },
  { label: "Go over it again", color: "usual" },
];

const LEGEND: LegendItem[] = [
  { label: "Comfortable", color: "below" },
  { label: "Reached too few times", color: "usual" },
  { label: "Edge of your comfortable zone", color: "text", line: "solid" },
  { label: "Your area", color: "accent", line: "solid" },
];
const CIRCLES: LegendItem = { label: "Where circles appear", color: "accent", line: "dashed" };

function Result({ drawing, found, area, options: o, onOptions, busy, setup }: {
  drawing: Drawing;
  found: Found;
  area: DriverArea | null;
  options: FinderOptions;
  onOptions: (patch: Partial<FinderOptions>) => void;
  busy: boolean;
  setup: Setup;
}) {
  const sides = area && edges(area);
  return (
    <div className="area-finder__result">
      <div className="area-finder__main">
        {area ? (
          <>
            <Numbers>
              <Stat label="Width" value={`${mm(area.w)} mm`} />
              <Stat label="Height" value={`${mm(area.h)} mm`} />
              <Stat label="X" value={`${mm(area.x)} mm`} />
              <Stat label="Y" value={`${mm(area.y)} mm`} />
              {area.rotation > 0 && <Stat label="Rotation" value={`${area.rotation}°`} />}
            </Numbers>
            <p className="area-finder__note">
              Type these into your tablet driver: it still has the full tablet.{sides && ` If it asks for the sides: ${sides} mm.`}
            </p>
          </>
        ) : (
          <Alert tone="warn">Not enough covered yet. Draw more, going over the same places again, or lower the passes needed.</Alert>
        )}
        <ChartPanel className="area-finder__map" legend={<Legend items={found.play ? [...LEGEND, CIRCLES] : LEGEND} />}>
          <ReachMap drawing={drawing} found={found} passes={o.passes} label={area ? `Your area on your tablet: ${areaSize(area)}` : "What you drew on your tablet"} />
        </ChartPanel>
      </div>
      <div className="area-finder__options">
        <Field label="Must be comfortable to reach" hint="Circles never appear at the edges of the screen, so those may lie outside your comfortable zone.">
          <Select value={o.target} onChange={(e) => onOptions({ target: e.target.value as FinderOptions["target"] })}>
            <option value="play">Where circles appear</option>
            <option value="screen">The whole screen</option>
          </Select>
        </Field>
        <Field label="Screen shape">
          <Select value={o.shape} onChange={(e) => onOptions({ shape: e.target.value as FinderOptions["shape"] })}>
            <option value="gear">As in Gear ({ratio(setup.screen_w_px, setup.screen_h_px)})</option>
            <option value="16:9">16:9</option>
            <option value="16:10">16:10</option>
            <option value="4:3">4:3</option>
            {o.target === "screen" && <option value="any">Any (largest area)</option>}
          </Select>
        </Field>
        {o.target === "play" && (
          <Option name="taller" label="Use more height" hint="Makes the area taller than your screen's shape. Moving up and down then takes more hand movement than moving sideways." format={(v) => `${v}%`} options={o} onOptions={onOptions} />
        )}
        <Option name="passes" label="Passes to count as comfortable" hint="How often you must have come back to a place. More is stricter." format={String} options={o} onOptions={onOptions} />
        <Option name="margin" label="Safety margin" hint="Kept free between the edge of your reach and your area." format={(v) => `${v} mm`} options={o} onOptions={onOptions} />
        <Switch label="Allow rotation" hint="Also tries areas turned by up to 30°." checked={o.tilt} onChange={(tilt) => onOptions({ tilt })} />
        {busy && <ApplyStatus state="pending">Working it out…</ApplyStatus>}
      </div>
    </div>
  );
}

function Option({ name, label, hint, format, options, onOptions }: {
  name: keyof typeof LIMITS;
  label: string;
  hint: string;
  format: (v: number) => string;
  options: FinderOptions;
  onOptions: (patch: Partial<FinderOptions>) => void;
}) {
  return (
    <Field label={<>{label}: <b>{format(options[name])}</b></>} hint={hint}>
      <Slider label={label} {...LIMITS[name]} value={options[name]} format={format} onChange={(v) => onOptions({ [name]: v })} />
    </Field>
  );
}

const MAP_W = 1400; // px of the picture, which is shown smaller

/** The tablet with what was drawn on it, the comfortable zone and the area found in it. */
function ReachMap({ drawing, found, passes, label }: { drawing: Drawing; found: Found; passes: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { dark } = useTheme();
  const height = Math.round((drawing.h / drawing.w) * MAP_W);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) paintMap(ctx, drawing, found, passes, chartTheme(dark), height);
  }, [drawing, found, passes, dark, height]);
  return <canvas ref={canvas} className="area-finder__canvas" width={MAP_W} height={height} role="img" aria-label={label} />;
}

function paintMap(ctx: CanvasRenderingContext2D, d: Drawing, { zone, area, play }: Found, passes: number, theme: ChartTheme, H: number) {
  const k = MAP_W / d.w;
  const { w, h } = d.grid;
  ctx.clearRect(0, 0, MAP_W, H);
  paintReach(ctx, reachOf(d.grid, passes, k), theme, 3);
  ctx.strokeStyle = alpha(theme.text, 0.2);
  ctx.lineWidth = 1.5;
  for (const line of d.lines) {
    ctx.beginPath();
    for (const p of line) ctx.lineTo(p[0] * k, p[1] * k);
    ctx.stroke();
  }
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 3;
  ctx.stroke(shape(outlines(w, h, (c) => zone[c] === 1), k));
  const box = (a: Area, draw: (w: number, h: number) => void) => {
    ctx.save();
    ctx.translate(a.cx * k, a.cy * k);
    ctx.rotate((a.deg * Math.PI) / 180);
    ctx.strokeStyle = C.accent;
    draw(a.w * k, a.h * k);
    ctx.restore();
  };
  if (area)
    box(area, (aw, ah) => {
      ctx.fillStyle = alpha(C.accent, 0.22);
      ctx.lineWidth = 6;
      ctx.fillRect(-aw / 2, -ah / 2, aw, ah);
      ctx.strokeRect(-aw / 2, -ah / 2, aw, ah);
    });
  if (play)
    box(play, (pw, ph) => {
      ctx.lineWidth = 5;
      ctx.setLineDash([16, 12]);
      ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
    });
}
