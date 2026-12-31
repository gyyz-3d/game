import type { Landmark, Language, Pose, TextPair } from "./types";
import type { Preferences } from "./conditions";
import { seasons, skies, weather } from "./conditions";
import { tourPath } from "../runtime/tour";
import type { Launch } from "./boot";

export const rooms = [
  ["class", "dezhong", "德忠楼教室", "Dezhong classroom"],
  ["dining", "hall-3", "第三食堂", "Canteen 3"],
  ["dorm", "dorm-1", "学生公寓", "Student residence"],
  ["library", "library", "阅览室", "Library reading room"],
  ["bridge", "skybridge", "空中连廊", "Skybridge"],
  ["science", "science", "科技楼", "Science building"],
  ["store", "campus-supermarket", "学生超市", "Campus store"],
  ["gym", "gym", "原体育馆", "Original gymnasium"],
  ["concert", "music", "音乐厅", "Concert hall"],
] as const;
export const routes = [
  {
    zh: "重走逸群楼",
    en: "Through Yiqun Hall",
    ids: ["entrance", "admin", "bi-garden", "pavilion", "academy"],
  },
  {
    zh: "湖畔与宿舍",
    en: "Life by the lake",
    ids: ["lake", "residences", "hall-3", "campus-supermarket"],
  },
  {
    zh: "西场旧时光",
    en: "Memories of the track",
    ids: ["west", "west-flags", "daxia-gym", "gym"],
  },
];
// These cues are specific to the game. The tour keeps the original landmark text.
export { districtStops as districtIndex } from "./district-stops";

type Tip = [aliases: string[], zh: string, en: string];

const bicycle: Tip = [
  ["骑车", "骑自行车", "取车", "qiche", "bike", "ride bicycle"],
  "步行走近车架，选「骑车」出发。",
  "Walk up to a bike and choose “Ride bicycle”.",
];
const tips: Record<string, Tip> = {
  nanming: [
    ["出校", "街区入口", "leave campus"],
    "从门内走向街边，选「探索观山湖区」前往校外。",
    "Walk towards the street and choose “Explore district” to leave campus.",
  ],
  "west-bike-shed": bicycle,
  "east-bike-shed": bicycle,
  dezhong: [
    ["教室", "jiaoshi", "classroom", "砂岩米", "YU7", "sand", "驾车"],
    "选「进入室内」参观教室，或在楼前找砂岩米色的 YU7。",
    "Choose “Go inside” to visit the classroom, or look for the sand-coloured YU7 outside.",
  ],
  courts: [
    ["月影灰", "YU7", "lunar grey", "驾车"],
    "楼前停着月影灰色的 YU7。走近后选「上车驾驶」。",
    "Walk up to the lunar grey YU7 outside and choose “Drive”.",
  ],
  senxun: [
    ["珍珠白", "YU7", "pearl white", "驾车"],
    "楼前停着珍珠白色的 YU7。走近后选「上车驾驶」。",
    "Walk up to the pearl white YU7 outside and choose “Drive”.",
  ],
  "hall-3": [
    ["取餐窗口", "蓝边桌椅", "canteen", "点餐", "吃饭", "lunch", "tray"],
    "沿蓝边桌椅走到五个窗口选菜。取餐后找空位坐下，吃完把餐盘送回任一窗口。",
    "Pick a dish at one of the five windows, sit at a free seat and return your tray to any window.",
  ],
  "dorm-1": [
    ["寝室", "qinshi", "宿舍内部", "dorm room", "夜读", "reading lamp"],
    "进入六人寝，看看每张书桌上的小物件。把时间调到晚上八点半，还能看到夜读的灯光。",
    "Look around a model six-person dorm. Set the clock to 20:30 to see the reading lamps.",
  ],
  library: [
    ["阅览室", "yuelanshi", "reading room"],
    "选「进入室内」到阅览室，沿书架间的过道走一走。",
    "Choose “Go inside” to explore the aisles of the reading room.",
  ],
  skybridge: [
    ["空中连廊", "kongzhonglianlang", "skybridge"],
    "选「进入室内」，从连廊里看两侧的校园。",
    "Choose “Go inside” to look out over campus from the walkway.",
  ],
  science: [
    ["机器狗", "jiqigou", "jqg", "机器人", "科创教室", "robot dog"],
    "选「进入室内」，走近机器狗就能唤醒它。",
    "Choose “Go inside” and approach the robot dog to wake it.",
  ],
  "campus-supermarket": [
    ["冷柜", "冰柜", "lenggui", "binggui", "fridge", "drinks"],
    "选「进入室内」，走到饮料前选「打开冷柜」。",
    "Choose “Go inside”, walk up to the drinks and select “Open the fridge”.",
  ],
  gym: [
    ["投篮", "toulan", "室内篮球", "shoot a basket", "indoor basketball"],
    "选「进入室内」，走近地上的篮球就能投篮。",
    "Choose “Go inside” and walk up to the basketball on the floor to take a shot.",
  ],
  music: [
    ["报告厅", "礼堂", "auditorium"],
    "选「进入室内」，从红色座椅之间望向舞台。",
    "Choose “Go inside” to see the stage from the rows of red seats.",
  ],
  lake: [
    [
      "游泳",
      "潜水",
      "水下",
      "youyong",
      "qianshui",
      "swim",
      "dive",
      "underwater",
    ],
    "靠近岸边选「游泳」，下潜看水底后选「回到岸边」。",
    "Choose “Go for a swim” near the water. Dive to explore, then select “Return to shore”.",
  ],
  yiqi: [
    ["坐下", "休息", "石凳", "sit", "seat"],
    "靠近石凳选「坐下」，再选「起身」继续走。",
    "Choose “Sit down” beside a stool, then “Stand” to carry on.",
  ],
  "changhong-boya": [
    ["坐下", "休息", "长椅", "sit", "bench"],
    "沿弧形长廊走近长椅，可以坐下看庭院。",
    "Follow the curved walkway to a bench and sit down to look across the courtyard.",
  ],
  "east-extension": [
    ["北楼台阶", "看台", "台下通道", "raised gallery"],
    "从球场一侧上台阶，可以向左右两端走。平台下也能通行。",
    "Climb the steps from the courts to explore either wing, or walk under the gallery.",
  ],
  "bi-garden": [
    ["月洞门", "栈道", "moon gate", "boardwalk"],
    "月门内暂未开放。面对月门向右走，可到方亭和正本书院。",
    "The garden beyond the gate is closed. Facing the gate, turn right for the pavilion and academy.",
  ],
  "yiqun-model": [
    ["校内模型", "沙盘模型", "scale model"],
    "从沙盘两侧都能绕到楼后，过斑马线就到园外。",
    "Pass the model on either side, then take the crossing to the garden.",
  ],
};

export function gameLandmarks(landmarks: Landmark[]): Landmark[] {
  return landmarks.map((place) => {
    const tip = tips[place.id];
    if (!tip) return place;
    const [aliases, zh, en] = tip;
    const room = rooms.find(([, id]) => id === place.id);
    const extra = room
      ? ["室内场景", "interiors", room[2], room[3], ...aliases]
      : aliases;
    return {
      ...place,
      aliases: [...new Set([...place.aliases, ...extra])],
      description: {
        zh: place.description.zh + zh,
        en: place.description.en + " " + en,
      },
    };
  });
}

type Entry = Pick<Landmark, "id" | "zh" | "en" | "description" | "aliases">;
export function matches(landmarks: Entry[], q: string) {
  const normalize = (value: string) =>
    value.normalize("NFKD").toLowerCase().replace(/[\p{M}\s·.‘’'_-]+/gu, "");
  const query = normalize(q);
  return query
    ? landmarks.filter((place) =>
      [place.zh, place.en, place.id, ...place.aliases]
        .some((value) => normalize(value).includes(query))
    )
    : landmarks;
}
export function guideLinks(
  { catalog, request: { lang, origin } }: Launch,
  here?: string,
) {
  type Link = { title: string; href: string; place?: string };
  const links: Link[] = [];
  const en = lang === "en";
  const stop = catalog.stops.find((entry) => entry.id === here);
  const link = (title: string, p?: TextPair & { id: string }, label = true) =>
    links.push({
      title,
      href: tourPath(lang, p),
      place: label && p ? p[lang] : undefined,
    });
  if (stop) link(en ? "Tour this place" : "查看此处导览", stop);
  else for (const p of catalog.stops) link(p[lang], p, false);
  if (origin) link(en ? "Back to start" : "回到出发地", origin);
  link(en ? "Campus overview" : "导览全景");
  return {
    links,
    ambiguous: !stop,
    english: en,
    label: en ? "Campus tour" : "校园导览",
    mode: "tour" as const,
  };
}

export function shareURL(
  url: string,
  lang: Language,
  id: string,
  detail?: {
    pose: Pose;
    state: Preferences;
    first: boolean;
    pitch: number;
    room?: number;
    lens?: string;
  },
) {
  const result = new URL(url);
  result.hash = "";
  result.search = "";
  result.searchParams.set("lang", lang);
  result.searchParams.set("place", id);
  if (detail) {
    const { pose: { x, y, z, yaw }, state, first, pitch, room } = detail;
    if (detail.lens) result.searchParams.set("lens", detail.lens);
    if (state.sky !== "clear") result.searchParams.set("sky", state.sky);
    if (room !== undefined && room >= 0) {
      result.searchParams.set("inside", rooms[room][0]);
    }
    result.searchParams.set(
      "scene",
      [x, y, z, Math.atan2(Math.sin(yaw), Math.cos(yaw)), pitch].map((n) =>
        Number(n.toFixed(4))
      )
        .concat(
          Number(first),
          Math.floor(state.hour * 60),
          seasons.indexOf(state.season),
          weather.indexOf(state.weather),
        ).join(","),
    );
  }
  return result.href;
}
export function snapshot(search: URLSearchParams) {
  const parts = search.get("scene")?.split(",");
  if (
    parts?.length !== 9 ||
    parts.some((s) => s.trim() === "" || !Number.isFinite(Number(s)))
  ) return;
  const [x, y, z, yaw, pitch, first, minutes, s, w] = parts.map(Number);
  const sky = skies.find((sky) => sky === (search.get("sky") ?? "clear"));
  if (
    !sky || (sky !== "clear" && w !== 0) || !seasons[s] || !weather[w] ||
    (w !== 0 && s !== 3) || ![0, 1].includes(first) ||
    minutes < 0 || minutes >= 1440 || Math.abs(pitch) > 1.37 ||
    Math.abs(yaw) > Math.PI * 2
  ) return;
  return {
    room: rooms.findIndex((room) => room[0] === search.get("inside")),
    pose: { x, y, z, yaw },
    first: !!first,
    pitch,
    preferences: {
      sky,
      hour: minutes / 60,
      season: seasons[s],
      weather: weather[w],
      clock: "manual" as const,
      autoWeather: false,
    },
  };
}
