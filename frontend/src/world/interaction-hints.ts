import type { Language, Mode } from "./types";

export type Prompt = { label: string; shortcut?: "ride" | "greet" | "land" };

const doorNames = {
  zh: ["主驾门", "副驾门", "左后门", "右后门"],
  en: ["Driver’s door", "Passenger door", "Rear left door", "Rear right door"],
};

export function doorName(index: number, lang: Language) {
  return doorNames[lang][index];
}

export function boardLabel(mode: Mode, lang: Language) {
  const en = lang === "en";
  return mode === "bike"
    ? (en ? "Ride bicycle" : "骑车")
    : mode === "fly"
    ? (en ? "Board orbiter" : "登上飞行器")
    : en
    ? "Drive"
    : "上车驾驶";
}

// G follows the live interaction resolver. F, C and Y still work independently
// when a higher-priority action (a seat, entrance, guided walk…) takes G.
export function interactionHints(
  lang: Language,
  primary: Prompt,
  vehicle: Mode | undefined,
  nearby: boolean,
  door?: { index: number; open: boolean },
) {
  const en = lang === "en";
  const alias = primary.shortcut;
  const keys = alias === "ride"
    ? "G F"
    : alias === "land"
    ? "G X F"
    : alias === "greet"
    ? "G Y"
    : "G";
  const name = door && doorName(door.index, lang);
  return {
    action: { keys, label: primary.label },
    rideAction: vehicle && alias !== "ride"
      ? { keys: "F", label: boardLabel(vehicle, lang) }
      : undefined,
    doorAction: door && name
      ? {
        keys: "C",
        label: en
          ? (door.open ? "Close " : "Open ") + name.toLowerCase()
          : (door.open ? "关闭" : "打开") + name,
      }
      : undefined,
    greetAction: nearby && alias !== "greet"
      ? { keys: "Y", label: en ? "Say hello" : "打招呼" }
      : undefined,
  };
}

export function motionHint(mode: Mode, swimming: boolean, lang: Language) {
  const en = lang === "en";
  if (swimming) return en ? "Space Rise · C Dive" : "空格 上浮 · C 下潜";
  if (mode === "fly") return en ? "Space Up · C Down" : "空格 上升 · C 下降";
  if (mode === "walk") return "";
  return en ? "Space Brake" : "空格 刹车";
}
