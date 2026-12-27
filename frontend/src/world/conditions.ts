import type { Environment } from "./types";

export const seasons = ["spring", "summer", "autumn", "winter"] as const;
export const skies = ["clear", "after", "rain", "cloudy"] as const;
export const weather = ["clear", "light", "heavy", "settled"] as const;
export const clocks = ["manual", "cycle", "local"] as const;
export const durations = [10, 20, 40, 60];
export const profiles = ["auto", "low", "medium", "high"] as const;
type Sound = "quiet" | "life";
type Climate = Pick<Environment, "season" | "weather" | "hour" | "sky">;
export interface Preferences extends Climate {
  clock: typeof clocks[number];
  minutes: number;
  autoWeather: boolean;
  models: typeof profiles[number];
  effects: typeof profiles[number];
  sound: Sound;
  levels: number[];
}

export function defaults(): Preferences {
  return {
    season: "summer",
    sky: "clear",
    weather: "clear",
    hour: 11,
    clock: "manual",
    minutes: 20,
    autoWeather: false,
    models: "auto",
    effects: "auto",
    sound: "quiet",
    levels: [60, 75, 60, 50],
  };
}

const settingsKey = "gyyz-environment-v1";
export function restore(): Preferences {
  try {
    return {
      ...defaults(),
      ...JSON.parse(localStorage.getItem(settingsKey) ?? "{}"),
    };
  } catch {
    return defaults();
  }
}
export function save(preferences: Preferences) {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(preferences));
  } catch { /* File URLs may not allow storage. */ }
}
export function setSeason(state: Preferences, index: number) {
  state.season = seasons[index];
  if (state.season !== "winter") {
    state.weather = "clear";
    state.autoWeather = false;
  }
}
export function setSky(state: Preferences, index: number) {
  state.sky = skies[index];
  state.autoWeather = false;
  state.weather = "clear";
}
export function setWeather(state: Preferences, index: number) {
  state.weather = weather[index];
  state.autoWeather = false;
  if (index > 0) {
    state.sky = "clear";
    state.season = "winter";
  }
}
export function timeText(hour: number) {
  const pad = (value: number) => String(Math.floor(value)).padStart(2, "0");
  return pad(hour) + ":" + pad(hour * 60 % 60);
}

export class Conditions {
  readonly env: Environment;
  private sinceWeather = 0;
  private direction = 1;
  private next = 60;
  private seconds = 0;
  private frames = 0;
  private warn = false;
  private autoFX: Environment["quality"];
  private autoModels: Environment["models"];
  private goodSamples = 0;
  constructor(
    readonly state: Preferences,
    readonly mobile: boolean,
    private hint: () => void,
    private max: 1 | 2 = 1,
  ) {
    if (max === 1 && state.models === "high") state.models = "medium";
    this.autoModels = mobile ? 1 : max;
    this.autoFX = mobile ? 1 : 2;
    this.env = {
      hour: state.hour,
      season: state.season,
      sky: state.sky,
      weather: state.weather,
      elapsed: 0,
      wind: 0,
      quality: this.autoFX,
      models: this.autoModels,
    };
    this.update(0);
  }
  update(dt: number, inside = false, now = Date.now()) {
    const { state, env } = this;
    if (state.clock === "cycle") {
      state.hour = (state.hour + dt * .4 / state.minutes) % 24;
    }
    if (state.clock === "local") state.hour = (now / 3600000 + 8) % 24;
    if (state.autoWeather && state.season === "winter") {
      if ((this.sinceWeather += dt) >= this.next) {
        this.sinceWeather = 0;
        this.next = 42 + Math.random() * 36;
        if (state.weather === "heavy") this.direction = -1;
        if (state.weather === "clear") this.direction = 1;
        const step = state.weather === "settled"
          ? 0
          : state.weather === "light" && this.direction < 0
          ? 3
          : weather.indexOf(state.weather) + this.direction;
        state.weather = weather[step];
      }
    } else this.sinceWeather = 0;
    env.hour = state.hour;
    env.sky = state.sky;
    env.weather = state.weather;
    env.season = state.season;
    env.indoors = inside;
    env.elapsed += dt;
    env.wind = .45 + .24 * Math.sin(env.elapsed * .4) +
      .19 * Math.sin(env.elapsed * .17);
    env.quality = state.effects === "auto"
      ? this.autoFX
      : profiles.indexOf(state.effects) - 1 as Environment["quality"];
    env.models = state.models === "auto" ? this.autoModels : Math.min(
      this.max,
      profiles.indexOf(state.models) - 1,
    ) as Environment["models"];
    return env;
  }
  sample(frameTime: number) {
    this.frames++;
    if ((this.seconds += frameTime) < 3) return;
    const fps = this.frames / this.seconds;
    this.seconds = this.frames = 0;
    const target = this.mobile ? 30 : 60;
    const fx = this.state.effects === "auto",
      geometry = this.state.models === "auto";
    // Remove expensive effects first. Require several smooth intervals before
    // promoting a tier to avoid reloading the same geometry at the threshold.
    if (fps < target * .78) {
      this.goodSamples = 0;
      if (fx && this.autoFX > 0) this.autoFX--;
      else if (geometry && this.autoModels > 0) this.autoModels--;
      else if ((!fx || !geometry) && !this.warn) {
        this.hint();
        this.warn = true;
      }
    } else if (fps > target * .97) {
      if (++this.goodSamples < 3) return;
      this.goodSamples = 0;
      if (geometry && this.autoModels < this.max) this.autoModels++;
      else if (fx && this.autoFX < 2) this.autoFX++;
    } else this.goodSamples = 0;
  }
}
