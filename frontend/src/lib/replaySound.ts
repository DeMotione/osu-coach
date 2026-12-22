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

const DRIFT_MS = 50; // the music is put back in step once it is this far off the replay (real ms)
const CHECK_EVERY_MS = 300; // how often that is checked (real ms)
const JUMP_MS = 250; // a frame further than this from the last (real ms): a seek, not playing on
const MAX_HITS_PER_FRAME = 6;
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
  private muted = false;
  private gone = false;
  private asked = false; // play() asked of the music, not yet stopped

  /** ``musicUrl``: the map's music (null: none on this computer); ``hitUrl``: the skin's hit sound (null: a click);
   * ``times``: {@link hitSoundTimes}; ``onMusic``: told what the music is doing. */
  constructor(
    musicUrl: string | null,
    private readonly hitUrl: string | null,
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
    this.wake();
    this.follow(t, rate, false); // where it stopped: on; moved since: there
  }

  /** A frame of the playing replay at map time ``t``; ``wall``: the clock's ms. */
  frame(t: number, rate: number, wall: number): void {
    if (Math.abs(t - this.last) > JUMP_MS * rate) {
      this.last = t; // moved: no hits for the stretch skipped, the music goes there
      this.follow(t, rate, true);
      return;
    }
    if (!this.muted && this.ctx && this.hit && this.gain) {
      const from = countUpTo(this.times, this.last);
      const to = Math.min(countUpTo(this.times, t), from + MAX_HITS_PER_FRAME);
      for (let i = from; i < to; i++) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.hit;
        src.connect(this.gain);
        src.start();
      }
    }
    this.last = t;
    if (wall - this.checked >= CHECK_EVERY_MS) {
      this.checked = wall;
      this.follow(t, rate, false);
    }
  }

  stop(): void {
    this.asked = false;
    this.music?.pause();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.music) this.music.muted = muted;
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

  /** The hits' sound, made ready the first time sound is allowed. */
  private wake(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.gain = ctx.createGain();
      this.gain.gain.value = HIT_VOLUME;
      this.gain.connect(ctx.destination);
      if (this.hitUrl) {
        // the skin's own sound (a skin may have an empty one on purpose: then hits are silent; one this browser can't
        // read: the click)
        void fetch(this.hitUrl)
          .then((r) => r.arrayBuffer())
          .then((b) => (b.byteLength ? ctx.decodeAudioData(b) : null))
          .then((buf) => {
            this.hit = buf; // an empty file: silent hits
          })
          .catch(() => {
            this.hit = click(ctx); // not a sound this browser reads: the click
          });
      } else this.hit = click(ctx);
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
