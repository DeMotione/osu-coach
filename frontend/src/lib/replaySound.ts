/** The sound of the replay player (#199): the map's music following the replay (at its speed), and a hit sound each
 * time the player hit a note, so a miss can be heard against the music too. */
import type { PlaybackNote } from "./replay";
import { countUpTo } from "./replayStats";

/** When a hit is heard, map ms, in order: a note's head when it was hit (when the key went down, early or late), a
 * slider's end when it was held to it, a spinner's end when it was spun. A miss makes no sound. */
export function hitSoundTimes(notes: readonly PlaybackNote[]): number[] {
  const out: number[] = [];
  for (const n of notes) {
    if (n.kind === "spinner") {
      if (n.result > 0) out.push(n.end_time);
      continue;
    }
    if (n.head_hit && n.error !== null && n.error !== undefined) out.push(n.time + n.error);
    if (n.kind === "slider" && n.end_hit) out.push(n.end_time);
  }
  return out.sort((a, b) => a - b);
}

// The replay follows the music (see musicAt), so the music is only moved when it is far off: each move of an audio
// element is a gap and a click in the sound, so moving it to stay within a frame of the replay made it stutter.
export const DRIFT_MS = 250; // the music is moved to the replay once it is this far off it (real ms)
const CHECK_EVERY_MS = 500; // how often that is checked (real ms)
const JUMP_MS = 250; // the replay this much further than the time that passed (real ms), or back: a seek
// the hits are handed to the audio clock this long before they sound (real ms), so a late frame can't delay them
const AHEAD_MS = 200;
const LATE_MS = 60; // a hit this late (real ms) is left out rather than heard at the wrong moment
const WAIT_MS = 3000; // how long the replay waits for the music at most, before it plays on without it (real ms)
const MUSIC_VOLUME = 0.6;
const HIT_VOLUME = 0.45;

/** A short click, for a skin without its own hit sound. */
function click(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 0.045);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate;
    const fade = Math.exp(-t * 90);
    d[i] = fade * (0.55 * Math.sin(2 * Math.PI * 1900 * t) + 0.35 * (Math.random() * 2 - 1));
  }
  return buf;
}

/** A limiter before the speakers. */
function limiter(ctx: AudioContext): AudioNode {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -6;
  c.knee.value = 6;
  c.ratio.value = 12;
  c.attack.value = 0.003;
  c.release.value = 0.12;
  c.connect(ctx.destination);
  return c;
}

/** What the music is doing: ``none`` (no music), ``loading``, ``ready`` (loaded, paused), ``playing``, ``blocked``
 * (the browser wouldn't start it without a press), ``failed`` (it couldn't be read). */
export type MusicState = "none" | "loading" | "ready" | "playing" | "blocked" | "failed";

export class ReplaySound {
  private readonly music: HTMLAudioElement | null;
  private ctx: AudioContext | null = null;
  private hit: AudioBuffer | null = null;
  private gain: GainNode | null = null;
  private checked = 0;
  private last = Number.NEGATIVE_INFINITY; // the map time last heard
  private lastWall = 0; // the clock's ms then
  private next = 0; // the first of the ``times`` not handed to the audio clock yet
  private pending: { src: AudioBufferSourceNode; when: number }[] = []; // handed over, maybe not heard yet
  private waitingSince: number | null = null; // the clock's ms the music began to load or to move
  private muted = false;
  private gone = false;
  private asked = false; // play() asked of the music, not yet stopped
  private volume = 1;
  private routed = false; // the music goes through the context (and its limiter)

  /** ``musicUrl``: the map's music (null: none on this computer); ``hitUrl``: the skin's hit sound (null: a click);
   * ``times``: {@link hitSoundTimes}; ``onMusic``: told what the music is doing. */
  constructor(
    musicUrl: string | null,
    private hitUrl: string | null,
    private readonly times: number[],
    private readonly onMusic: (state: MusicState) => void = () => undefined,
  ) {
    this.music = musicUrl && typeof Audio !== "undefined" ? new Audio(musicUrl) : null;
    const m = this.music;
    if (m) {
      m.preload = "auto";
      m.preservesPitch = true;
      m.volume = MUSIC_VOLUME;
      m.addEventListener("canplay", () => m.paused && this.tell("ready"));
      m.addEventListener("playing", () => this.tell("playing"));
      m.addEventListener("pause", () => {
        this.asked = false;
        this.tell("ready");
      });
      m.addEventListener("error", () => this.tell("failed"));
    }
    this.tell(m ? "loading" : "none");
  }

  /** Start hearing the replay at map time ``t``, ``rate`` map ms per real ms (pressing play: browsers allow sound
   * then). */
  start(t: number, rate: number): void {
    this.last = t;
    this.lastWall = performance.now();
    this.waitingSince = null;
    this.cue(t);
    this.wake();
    this.follow(t, rate, false); // where it stopped: on; moved since: there
  }

  /** A frame of the playing replay at map time ``t``; ``wall``: the clock's ms. A late frame is no seek: the music
   * played on meanwhile and is where it should be (moving it would be heard as a gap). */
  frame(t: number, rate: number, wall: number): void {
    const before = this.last;
    const passed = Math.max(0, wall - this.lastWall) * rate;
    this.last = t;
    this.lastWall = wall;
    if (t - before > passed + JUMP_MS * rate || before - t > JUMP_MS * rate) {
      this.cue(t); // moved: no hits for the stretch skipped, the music goes there
      this.follow(t, rate, true);
      return;
    }
    if (this.waiting(wall)) {
      this.cue(t); // the replay stands still: so do its hits
      return;
    }
    this.schedule(t, rate);
    if (wall - this.checked >= CHECK_EVERY_MS || (before < 0 && t >= 0)) {
      this.checked = wall;
      this.follow(t, rate, false);
    }
  }

  /** Whether the replay should stand still for the music: it is to play, but still loads or moves there. Not for
   * longer than {@link WAIT_MS}: a replay never hangs on its music. */
  waiting(wall: number): boolean {
    const m = this.music;
    if (!m || m.paused || m.error || !(m.seeking || m.readyState < 3)) {
      this.waitingSince = null;
      return false;
    }
    this.waitingSince ??= wall;
    return wall - this.waitingSince < WAIT_MS;
  }

  stop(): void {
    this.asked = false;
    this.cue(this.last);
    this.music?.pause();
  }

  /** Where the music is, map ms, while it plays on undisturbed (null: not playing, moving, waiting for data): the
   * replay's clock follows it, so the two stay together without moving the music. */
  musicAt(): number | null {
    const m = this.music;
    if (!m || m.paused || m.seeking || m.readyState < 3) return null;
    return m.currentTime * 1000;
  }

  /** The loudness of the music and the hits, 0–1. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.music) this.music.volume = MUSIC_VOLUME * this.volume;
    if (this.gain) this.gain.gain.value = HIT_VOLUME * this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.cue(this.last);
    if (this.music) this.music.muted = muted;
  }

  /** Another skin's hit sound (null: a click); the music plays on. */
  setHitSound(url: string | null): void {
    if (url === this.hitUrl) return;
    this.hitUrl = url;
    if (this.ctx) this.loadHit(this.ctx);
  }

  dispose(): void {
    this.gone = true;
    if (this.music) {
      this.music.pause();
      this.music.removeAttribute("src");
    }
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private tell(state: MusicState): void {
    if (!this.gone) this.onMusic(state);
  }

  /** The next hits are those after ``t``: the ones handed over but not heard yet are taken back. */
  private cue(t: number): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const p of this.pending) if (p.when > now) p.src.stop();
    this.pending = [];
    this.next = countUpTo(this.times, t);
  }

  /** Hand the hits of the next moment to the audio clock, each to sound at its own time. */
  private schedule(t: number, rate: number): void {
    const { ctx, hit, gain } = this;
    if (this.muted || !ctx || !hit || !gain) {
      this.next = Math.max(this.next, countUpTo(this.times, t));
      return;
    }
    const now = ctx.currentTime;
    this.pending = this.pending.filter((p) => p.when > now);
    const until = countUpTo(this.times, t + AHEAD_MS * rate);
    for (; this.next < until; this.next++) {
      const wait = (this.times[this.next] - t) / rate;
      if (wait < -LATE_MS) continue;
      const src = ctx.createBufferSource();
      src.buffer = hit;
      src.connect(gain);
      const when = now + Math.max(0, wait) / 1000;
      src.start(when);
      this.pending.push({ src, when });
    }
  }

  /** The sound of the hits: the skin's own (it may have an empty one on purpose: then hits are silent), or the click
   * when it has none or one this browser can't read. */
  private loadHit(ctx: AudioContext): void {
    const url = this.hitUrl;
    if (!url) {
      this.hit = click(ctx);
      return;
    }
    void fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`hit sound: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((b) => (b.byteLength ? ctx.decodeAudioData(b) : null))
      .catch(() => click(ctx))
      .then((buf) => {
        if (url === this.hitUrl) this.hit = buf; // not if another skin was chosen meanwhile
      });
  }

  /** The hits' sound, made ready the first time sound is allowed. */
  private wake(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      // the hits and the music through one limiter: many hits at once over a loud song no longer clip (crackle)
      const out: AudioNode = typeof ctx.createDynamicsCompressor === "function" ? limiter(ctx) : ctx.destination;
      this.gain = ctx.createGain();
      this.gain.gain.value = HIT_VOLUME * this.volume;
      this.gain.connect(out);
      if (this.music && !this.routed && typeof ctx.createMediaElementSource === "function") {
        try {
          ctx.createMediaElementSource(this.music).connect(out);
          this.routed = true;
        } catch {
          // already routed or not allowed: the music plays on its own
        }
      }
      this.loadHit(ctx);
    }
    void this.ctx.resume().catch(() => undefined);
  }

  /** The music at map time ``t`` and the replay's speed, playing (before the song starts: waiting). */
  private follow(t: number, rate: number, force: boolean): void {
    const m = this.music;
    if (!m) return;
    const speed = Math.min(4, Math.max(0.0625, rate));
    if (m.playbackRate !== speed) m.playbackRate = speed;
    if (t < 0 || (Number.isFinite(m.duration) && t / 1000 >= m.duration)) {
      if (!m.paused) m.pause();
      this.asked = false;
      return;
    }
    if (force || Math.abs(m.currentTime * 1000 - t) > DRIFT_MS * rate) m.currentTime = t / 1000;
    if (m.paused && !this.asked) {
      this.asked = true;
      void m.play()?.catch((e: unknown) => {
        this.asked = false;
        // not allowed without a press (Safari, a strict Firefox); a pause before it started is no failure
        if (e instanceof DOMException && e.name === "NotAllowedError") this.tell("blocked");
      });
    }
  }
}
