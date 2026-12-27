import type { Source } from "./source";
import type { Preferences } from "./conditions";
import type { Mode } from "./types";

type Cue =
  | "sopenCar"
  | "scloseCar"
  | "signite"
  | "ssplash"
  | "sdoor"
  | "sswish"
  | "sbot"
  | "scat"
  | "spiano"
  | "smeal"
  | "sbell"
  | "smark";

export class Soundscape {
  private context?: AudioContext;
  private readonly tracks = new Map<string, Promise<AudioBuffer>>();
  private readonly playing = new Map<
    string,
    { node: AudioBufferSourceNode; gain: GainNode; volume: number }
  >();
  private readonly failed = new Set<string>();
  private distance = 0;
  private step = 0;
  enabled = false;
  constructor(
    private source: Source,
    private mix: Preferences,
    private missed: () => void,
  ) {}
  async toggle() {
    const context = this.context ??= new AudioContext();
    this.enabled = !this.enabled;
    if (this.enabled) {
      for (const id of this.failed) this.tracks.delete(id);
      this.failed.clear();
      await context.resume();
    } else await context.suspend();
  }
  private load(id: string) {
    if (!this.tracks.has(id)) {
      this.tracks.set(
        id,
        this.source.read(id)
          .then((data) => this.context!.decodeAudioData(data.slice(0))),
      );
    }
    return this.tracks.get(id)!;
  }
  cue(id: Cue) {
    if (!this.enabled) return;
    const { levels } = this.mix;
    this.play(id, levels[0] * levels[id === "ssplash" ? 1 : 3] / 10000, false);
  }
  private play(id: string, volume: number, loop: boolean, rate = 1) {
    const ctx = this.context!;
    const current = this.playing.get(id);
    if (this.failed.has(id) || (!current && volume <= 0)) return;
    if (current) {
      if (
        Math.abs(current.volume - volume) > .004 || (!volume && current.volume)
      ) {
        current.gain.gain.setTargetAtTime(volume, ctx.currentTime, .18);
        current.volume = volume;
      }
      if (Math.abs(current.node.playbackRate.value - rate) > .005) {
        current.node.playbackRate.value = rate;
      }
      return;
    }
    const node = ctx.createBufferSource(), gain = ctx.createGain();
    node.connect(gain).connect(ctx.destination);
    gain.gain.value = volume;
    node.loop = loop;
    node.playbackRate.value = rate;
    if (loop) this.playing.set(id, { node, gain, volume });
    this.load(id).then((buffer) => {
      if (ctx.state === "closed" || (!loop && !this.enabled)) return;
      node.buffer = buffer;
      node.start();
    }).catch(() => {
      this.playing.delete(id);
      this.failed.add(id);
      if (this.failed.size === 1) this.missed();
    });
  }
  update(
    distance: number,
    mode: Mode,
    speed: number,
    room: boolean,
    water: number,
    grass: boolean,
    craft: boolean,
    depth: number,
  ) {
    if (!this.enabled || !this.context) return;
    const { levels, hour, sound } = this.mix;
    const [, nature, steps, activity] = levels.map((v) =>
      v * levels[0] / 10000
    );
    const night = hour < 6 || hour >= 19;
    const submerged = depth > .1;
    this.play("swind", room || submerged ? 0 : nature * .55, true);
    this.play(
      "srainfall",
      this.mix.sky === "rain" && !submerged ? nature * (room ? .10 : .48) : 0,
      true,
    );
    this.play(
      "slakeNight",
      !room && night && !submerged ? nature * .64 : 0,
      true,
    );
    this.play(
      "swaterfront",
      room ? 0 : nature * water,
      true,
      submerged ? .63 : 1,
    );
    this.play(
      "syard",
      sound === "life" && !room && !night && !submerged ? activity * .6 : 0,
      true,
    );
    this.play("shall", sound === "life" && room ? activity * .6 : 0, true);
    // The old car and jetpack tracks contain identical samples.
    const driving = mode === "car";
    const motor = driving ? .61 : mode === "fly" && !craft ? .54 : 0;
    this.play(
      "sengine",
      motor * activity,
      true,
      driving ? .61 + Math.min(1.62, .039 * speed) : .87 + .019 * speed,
    );
    this.play(
      "styres",
      mode === "car" ? activity * Math.min(.49, speed * .022) : 0,
      true,
      .68 + speed * .023,
    );
    this.play("sturbines", mode === "fly" && craft ? activity * .42 : 0, true);
    if (mode === "walk" && (this.distance += distance) > .79) {
      this.distance = 0;
      this.play(
        (grass ? "sgrass" : "sstone") + (this.step++ % 4),
        steps,
        false,
        1 + Math.random() * .08,
      );
    }
  }
  pause(paused: boolean) {
    if (!this.context || !this.enabled) return;
    if (paused) void this.context.suspend();
    else void this.context.resume();
  }
  dispose() {
    for (const { node } of this.playing.values()) node.disconnect();
    this.playing.clear();
    this.tracks.clear();
    void this.context?.close();
  }
}
