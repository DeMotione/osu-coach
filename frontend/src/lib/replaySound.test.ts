import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlaybackNote } from "./replay";
import { ReplaySound, hitSoundTimes } from "./replaySound";

const note = (time: number, result: number, over: Partial<PlaybackNote> = {}): PlaybackNote => ({
  kind: "circle", time, end_time: time, x: 0, y: 0, combo: 1, colour: 0, spans: 1, path: [], result,
  head_hit: result > 0, end_hit: null, error: result > 0 ? 0 : null, ...over,
});

/** A stand-in for the browser's audio element: what the music was told. */
class FakeAudio {
  static last: FakeAudio | null = null;
  currentTime = 0;
  playbackRate = 1;
  paused = true;
  muted = false;
  volume = 1;
  duration = 100;
  preload = "";
  preservesPitch = false;
  constructor(public src: string) {
    FakeAudio.last = this;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {}
  addEventListener() {}
}

/** Music the browser won't start without a press. */
class HeldBackAudio extends FakeAudio {
  override play() {
    return Promise.reject(new DOMException("no press", "NotAllowedError"));
  }
}

/** A stand-in for the web audio context: how many hit sounds were started, when, and how many taken back. */
class FakeContext {
  static started = 0;
  static when: number[] = [];
  static stopped = 0;
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  createGain() {
    return { gain: { value: 1 }, connect() {} };
  }
  createBuffer(_c: number, n: number) {
    return { getChannelData: () => new Float32Array(n) };
  }
  createBufferSource() {
    return { buffer: null, connect() {}, start: (at = 0) => void (FakeContext.started++, FakeContext.when.push(at)), stop: () => void FakeContext.stopped++ };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

/** The music element made last. */
const lastAudio = (): FakeAudio | null => FakeAudio.last;

afterEach(() => {
  vi.unstubAllGlobals();
  FakeContext.started = 0;
  FakeContext.when = [];
  FakeContext.stopped = 0;
});

describe("the replay player's sound (#199)", () => {
  it("hears a hit when the key went down on a note, a held slider end and a spun spinner; never a miss", () => {
    const notes = [
      note(1000, 300, { error: -12 }),
      note(2000, 0),
      note(3000, 100, { kind: "slider", end_time: 3400, end_hit: true, error: 20 }),
      note(4000, 300, { kind: "slider", end_time: 4400, end_hit: false }),
      note(5000, 300, { kind: "spinner", end_time: 6000, head_hit: false, error: null }),
      note(7000, 0, { kind: "spinner", end_time: 8000, head_hit: false, error: null }),
    ];
    expect(hitSoundTimes(notes)).toEqual([988, 3020, 3400, 4000, 6000]);
  });

  it("plays the music where the replay is, at its speed, and a hit sound for each hit passed while playing", () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeContext);
    const sound = new ReplaySound("/music", null, [1000, 1010, 5000]);
    const music = lastAudio() as FakeAudio;
    sound.start(900, 1.5);
    expect(music.paused).toBe(false);
    expect(music.currentTime).toBeCloseTo(0.9);
    expect(music.playbackRate).toBe(1.5);

    sound.frame(1020, 1.5, 16); // two hits passed
    expect(FakeContext.started).toBe(2);
    sound.frame(4000, 1.5, 32); // a jump (a seek): no hits for the stretch skipped, the music goes there
    expect(FakeContext.started).toBe(2);
    expect(music.currentTime).toBeCloseTo(4);

    sound.setMuted(true);
    sound.frame(5010, 1.5, 48);
    expect(FakeContext.started).toBe(2);
    expect(music.muted).toBe(true);

    sound.stop();
    expect(music.paused).toBe(true);
  });

  it("waits with the music before the song starts and needs none to sound the hits", () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeContext);
    FakeAudio.last = null;
    const quiet = new ReplaySound(null, null, [10]);
    expect(lastAudio()).toBeNull();
    quiet.start(0, 1);
    quiet.frame(20, 1, 16);
    expect(FakeContext.started).toBe(1);

    const early = new ReplaySound("/music", null, []);
    early.start(-500, 1); // the lead-in before the song
    expect(lastAudio()?.paused).toBe(true);
  });

  it("sets the loudness of the music and the hits together", () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeContext);
    const sound = new ReplaySound("/music", null, []);
    const music = lastAudio() as FakeAudio;
    sound.setVolume(0.5);
    expect(music.volume).toBeCloseTo(0.3);
    sound.setVolume(2);
    expect(music.volume).toBeCloseTo(0.6);
    sound.setVolume(0);
    expect(music.volume).toBe(0);
  });

  it("moves the music only when it is far off the replay, and tells the replay where the music is", () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeContext);
    const sound = new ReplaySound("/music", null, []);
    const music = lastAudio() as FakeAudio & { readyState: number; seeking: boolean };
    music.readyState = 4;
    music.seeking = false;
    expect(sound.musicAt()).toBeNull(); // not playing
    sound.start(10_000, 1);
    music.currentTime = 10.1; // 100 ms ahead of the replay: left alone (moving it would be heard)
    sound.frame(10_016, 1, 1000);
    expect(music.currentTime).toBeCloseTo(10.1);
    expect(sound.musicAt()).toBeCloseTo(10_100);
    music.currentTime = 11; // a second off: moved
    sound.frame(10_032, 1, 2000);
    expect(music.currentTime).toBeCloseTo(10.032);
  });

  it("hands the hits to the audio clock ahead of time, each at its moment, and takes them back when it stops", () => {
    vi.stubGlobal("AudioContext", FakeContext);
    vi.spyOn(performance, "now").mockReturnValue(0);
    const sound = new ReplaySound(null, null, [1050, 1150, 1900]);
    sound.start(1000, 1);
    sound.frame(1000, 1, 0);
    expect(FakeContext.when).toEqual([0.05, 0.15]); // the third is too far ahead yet
    sound.frame(1016, 1, 16);
    expect(FakeContext.started).toBe(2); // each only once
    sound.stop();
    expect(FakeContext.stopped).toBe(2);
    sound.start(1016, 2); // twice as fast: they come in half the time
    sound.frame(1016, 2, 16);
    expect(FakeContext.when.slice(2)).toEqual([0.017, 0.067]);
  });

  it("leaves the music where it is after a late frame, but follows a jump of the replay", () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeContext);
    vi.spyOn(performance, "now").mockReturnValue(0);
    const sound = new ReplaySound("/music", null, []);
    const music = lastAudio() as FakeAudio;
    sound.start(10_000, 1);
    music.currentTime = 10.45; // it played on through the 400 ms without a frame
    sound.frame(10_400, 1, 400);
    expect(music.currentTime).toBeCloseTo(10.45);
    sound.frame(15_400, 1, 416);
    expect(music.currentTime).toBeCloseTo(15.4);
  });

  it("says when the browser holds the music back, so the player can ask for a press", async () => {
    vi.stubGlobal("Audio", HeldBackAudio);
    const states: string[] = [];
    const sound = new ReplaySound("/music", null, [], (st) => states.push(st));
    sound.start(1000, 1);
    await Promise.resolve();
    await Promise.resolve();
    expect(states).toEqual(["loading", "blocked"]);
    sound.dispose();
  });
});
